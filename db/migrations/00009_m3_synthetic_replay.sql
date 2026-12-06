-- +goose Up
-- +goose StatementBegin
DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'curbos_rule_auditor') THEN
        CREATE ROLE curbos_rule_auditor NOLOGIN;
    END IF;
    IF EXISTS (
        SELECT FROM pg_roles r WHERE r.rolname = 'curbos_rule_auditor'
        AND (r.rolcanlogin OR r.rolsuper OR r.rolcreaterole OR r.rolcreatedb
             OR r.rolbypassrls OR r.rolreplication
             OR EXISTS (SELECT FROM pg_auth_members m WHERE m.member = r.oid))
    ) THEN
        RAISE EXCEPTION 'Unsafe synthetic audit capability';
    END IF;
END
$$;

-- A historical activation and immutable reviews identify former authorized
-- evidence. Current scope selection and live review revocation are immaterial
-- here. Current source rights and the separate audit capability still apply.
CREATE FUNCTION rules.read_replay_pin_v1(
    p_scope text, p_release uuid, p_batch uuid, p_zone text, p_rule_set uuid,
    p_review uuid, p_digest text, p_activated bigint, p_authorized_at timestamptz
) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp SET timezone = 'UTC' AS $$
    SELECT jsonb_build_object(
        'observed_at', statement_timestamp(),
        'manifest', v.manifest,
        'binding', jsonb_build_object(
            'target', jsonb_build_object(
                'Resource', z.source_zone_id, 'Geometry', z.geometry_sha256,
                'Orientation', z.road_reference || ':zone-order-v1', 'Jurisdiction', v.scope_key,
                'Side', CASE z.street_side WHEN 'LEFT' THEN 1 WHEN 'RIGHT' THEN 2 END
            ),
            'manifest_version', v.manifest_version,
            'manifest_sha256', v.manifest_sha256,
            'review', jsonb_build_object(
                'id', review.review_id, 'reviewer', review.reviewer, 'authority', review.authority,
                'valid_from', review.valid_from, 'valid_until', review.valid_until
            ),
            'evidence', links.evidence
        )
    )
    FROM rules.rule_set_version v
    JOIN rules.rule_set_review review USING (rule_set_id, manifest_sha256)
    JOIN sources.dataset_release r USING (scope_key, release_id, batch_id)
    JOIN geo.release_curb_zone z USING (release_id, source_zone_id)
    JOIN publication.release_evidence e USING (release_id)
    JOIN publication.release_verification verified USING (release_id)
    JOIN publication.release_approval approved USING (release_id)
    JOIN publication.synthetic_fixture f USING (scope_key, batch_id)
    JOIN sources.source_dataset d ON d.dataset_id = f.dataset_id
    JOIN sources.activation_event event ON event.scope_key = r.scope_key
        AND event.to_release_id = r.release_id AND event.pointer_version_after = p_activated
    CROSS JOIN LATERAL (
        SELECT count(*) AS verified_count, coalesce(jsonb_agg(jsonb_build_object(
            'ref', item.evidence_ref, 'locator', item.record_locator, 'batch', item.batch_id,
            'role', item.component_role, 'artifact', a.artifact_id, 'dataset', a.dataset_id,
            'sha256', a.content_sha256
        ) ORDER BY item.evidence_ref COLLATE "C"), '[]'::jsonb) AS evidence
        FROM rules.rule_set_evidence item
        JOIN sources.import_artifact j USING (batch_id, component_role, artifact_id)
        JOIN sources.raw_artifact a USING (artifact_id)
        WHERE item.rule_set_id = v.rule_set_id AND item.batch_id = v.batch_id
          AND a.dataset_id = d.dataset_id AND a.component_role = item.component_role
          AND a.artifact_id::text = e.lineage->'artifacts'->item.component_role->>'artifact_id'
          AND a.content_sha256 = e.lineage->'artifacts'->item.component_role->>'sha256'
          AND nullif(btrim(approved.evidence->'artifact_rights'->>a.artifact_id::text), '') IS NOT NULL
          AND coalesce(a.metadata->>'original_source_uri', '') ~ '^https://synthetic-cds[.]invalid/'
    ) links
    WHERE pg_has_role(session_user, 'curbos_rule_auditor', 'MEMBER')
      AND (v.scope_key, v.release_id, v.batch_id, v.source_zone_id, v.rule_set_id,
           review.review_id, v.manifest_sha256, v.codec_version) =
          (p_scope, p_release, p_batch, p_zone, p_rule_set, p_review, p_digest, 1)
      AND r.status = 'FROZEN' AND v.scope_key ~ '^synthetic-'
      AND d.publisher_key = 'synthetic-test' AND d.source_profile = 'synthetic-cds-json'
      AND d.dataset_key ~ '^synthetic-' AND d.catalog_uri ~ '^https://synthetic-cds[.]invalid/'
      AND d.rights_status = 'APPROVED' AND nullif(btrim(d.rights_reference), '') IS NOT NULL
      AND d.dataset_id::text = e.lineage->>'dataset_id'
      AND r.batch_id::text = e.lineage->>'batch_id' AND r.scope_key = e.lineage->>'scope_key'
      AND f.stage_sha256 = e.lineage->>'stage_report_sha256'
      AND event.action IN ('ACTIVATE', 'ROLLBACK')
      AND event.happened_at <= p_authorized_at AND p_authorized_at <= statement_timestamp()
      AND review.reviewer <> v.registered_by AND review.authority = v.manifest->>'ReviewAuthority'
      AND z.policy_ref_status = 'COMPLETE' AND z.geometry_evidence = 'SOURCE_REPORTED'
      AND z.street_side IN ('LEFT', 'RIGHT') AND nullif(btrim(z.road_reference), '') IS NOT NULL
      AND links.verified_count = (
          SELECT count(*) FROM rules.rule_set_evidence item WHERE item.rule_set_id = v.rule_set_id
      );
$$;
-- +goose StatementEnd

REVOKE ALL ON FUNCTION rules.read_replay_pin_v1(text, uuid, uuid, text, uuid, uuid, text, bigint, timestamptz) FROM PUBLIC;
GRANT USAGE ON SCHEMA rules TO curbos_rule_auditor;
GRANT EXECUTE ON FUNCTION rules.read_replay_pin_v1(text, uuid, uuid, text, uuid, uuid, text, bigint, timestamptz) TO curbos_rule_auditor;

-- +goose Down
DROP FUNCTION rules.read_replay_pin_v1(text, uuid, uuid, text, uuid, uuid, text, bigint, timestamptz);
REVOKE USAGE ON SCHEMA rules FROM curbos_rule_auditor;
