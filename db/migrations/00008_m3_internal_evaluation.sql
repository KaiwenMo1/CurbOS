-- +goose Up
-- The same read gate supplies the initial snapshot and the fresh use-time
-- check. p_load controls whether the already-authorized payload is returned.
-- +goose StatementBegin
CREATE FUNCTION rules.read_evaluation_pin_v1(
    p_scope text, p_release uuid, p_batch uuid, p_zone text, p_rule_set uuid,
    p_review uuid, p_digest text, p_assessed_at text, p_load boolean, p_binding jsonb
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp SET timezone = 'UTC' AS $$
DECLARE
    observed_at timestamptz := statement_timestamp();
    observed_exact text := to_char(observed_at, 'YYYY-MM-DD"T"HH24:MI:SS.US') || '000Z';
    response jsonb := jsonb_build_object('observed_at', observed_at);
    release_gate jsonb;
    version rules.rule_set_version%ROWTYPE;
    review rules.rule_set_review%ROWTYPE;
    target jsonb;
    release_lineage jsonb;
    artifact_rights jsonb;
    binding jsonb;
BEGIN
    PERFORM publication.require_role('curbos_rule_reader');
    IF p_release IS NULL OR p_digest IS NULL OR p_assessed_at IS NULL
       OR p_assessed_at !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{9}Z$' THEN
        RETURN response || '{"code":"SNAPSHOT_INVALID"}'::jsonb;
    END IF;

    -- Reuse the guarded v6 metadata read, including its historical pin rules.
    -- All predicates below see the same PostgreSQL statement snapshot.
    release_gate := discovery.read_synthetic(p_scope, p_release, NULL, NULL, NULL, NULL);
    IF release_gate->>'publication_state' IS DISTINCT FROM 'ACTIVE'
       OR release_gate->>'release_id' IS DISTINCT FROM p_release::text THEN
        RETURN response || '{"code":"NO_ELIGIBLE_RELEASE"}'::jsonb;
    END IF;

    SELECT * INTO version FROM rules.rule_set_version
    WHERE (rule_set_id, scope_key, release_id, batch_id, source_zone_id, codec_version, manifest_sha256) =
        (p_rule_set, p_scope, p_release, p_batch, p_zone, 1, p_digest);
    IF NOT FOUND THEN
        RETURN response || '{"code":"SNAPSHOT_INVALID"}'::jsonb;
    END IF;
    SELECT * INTO review FROM rules.rule_set_review
    WHERE (review_id, rule_set_id, manifest_sha256) = (p_review, p_rule_set, p_digest);
    IF NOT FOUND OR review.reviewer = version.registered_by
       OR review.authority IS DISTINCT FROM version.manifest->>'ReviewAuthority' THEN
        RETURN response || '{"code":"SNAPSHOT_INVALID"}'::jsonb;
    END IF;
    -- The stored endpoints and supplied assessment instant use fixed UTC
    -- strings with nine digits. The database clock has microsecond precision.
    IF EXISTS (SELECT FROM rules.rule_review_revocation WHERE review_id = p_review)
       OR p_assessed_at COLLATE "C" < review.valid_from OR p_assessed_at COLLATE "C" >= review.valid_until
       OR observed_exact COLLATE "C" < review.valid_from OR observed_exact COLLATE "C" >= review.valid_until THEN
        RETURN response || '{"code":"EVIDENCE_REVOKED"}'::jsonb;
    END IF;

    SELECT jsonb_build_object(
        'Resource', z.source_zone_id, 'Geometry', z.geometry_sha256,
        'Orientation', z.road_reference || ':zone-order-v1', 'Jurisdiction', p_scope,
        'Side', CASE z.street_side WHEN 'LEFT' THEN 1 WHEN 'RIGHT' THEN 2 END
    ), e.lineage, a.evidence->'artifact_rights'
    INTO target, release_lineage, artifact_rights
    FROM geo.release_curb_zone z
    JOIN publication.release_evidence e USING (release_id)
    JOIN publication.release_approval a USING (release_id)
    WHERE z.release_id = p_release AND z.source_zone_id = p_zone
      AND z.policy_ref_status = 'COMPLETE' AND z.geometry_evidence = 'SOURCE_REPORTED'
      AND z.street_side IN ('LEFT', 'RIGHT') AND nullif(btrim(z.road_reference), '') IS NOT NULL;
    IF NOT FOUND OR target IS DISTINCT FROM version.manifest->'Target'
       OR release_lineage->>'batch_id' IS DISTINCT FROM p_batch::text
       OR release_lineage->>'scope_key' IS DISTINCT FROM p_scope THEN
        RETURN response || '{"code":"SNAPSHOT_INVALID"}'::jsonb;
    END IF;

    IF EXISTS (
        SELECT FROM rules.rule_set_evidence e
        LEFT JOIN sources.import_artifact j USING (batch_id, component_role, artifact_id)
        LEFT JOIN sources.raw_artifact a ON a.artifact_id = j.artifact_id
        WHERE e.rule_set_id = p_rule_set AND (
            e.batch_id <> p_batch OR a.artifact_id IS NULL
            OR a.dataset_id::text IS DISTINCT FROM release_lineage->>'dataset_id'
            OR a.component_role <> e.component_role
            OR a.artifact_id::text IS DISTINCT FROM release_lineage->'artifacts'->e.component_role->>'artifact_id'
            OR a.content_sha256 IS DISTINCT FROM release_lineage->'artifacts'->e.component_role->>'sha256'
            OR nullif(btrim(artifact_rights->>a.artifact_id::text), '') IS NULL
        )
    ) THEN
        RETURN response || '{"code":"SNAPSHOT_INVALID"}'::jsonb;
    END IF;
    -- v1 citations are restricted to that exact release dataset. Check its
    -- current usage rights through the actual registered dependency.
    IF NOT EXISTS (
        SELECT FROM sources.source_dataset d
        WHERE d.dataset_id::text = release_lineage->>'dataset_id'
          AND d.rights_status = 'APPROVED' AND nullif(btrim(d.rights_reference), '') IS NOT NULL
    ) THEN
        RETURN response || '{"code":"EVIDENCE_REVOKED"}'::jsonb;
    END IF;

    binding := jsonb_build_object(
        'target', target,
        'manifest_version', version.manifest_version,
        'manifest_sha256', version.manifest_sha256,
        'review', jsonb_build_object(
            'id', review.review_id, 'reviewer', review.reviewer, 'authority', review.authority,
            'valid_from', review.valid_from, 'valid_until', review.valid_until
        ),
        'evidence', coalesce((
            SELECT jsonb_agg(jsonb_build_object(
                'ref', e.evidence_ref, 'locator', e.record_locator, 'batch', e.batch_id,
                'role', e.component_role, 'artifact', a.artifact_id, 'dataset', a.dataset_id,
                'sha256', a.content_sha256
            ) ORDER BY e.evidence_ref COLLATE "C")
            FROM rules.rule_set_evidence e JOIN sources.raw_artifact a USING (artifact_id)
            WHERE e.rule_set_id = p_rule_set
        ), '[]'::jsonb)
    );
    IF NOT coalesce(p_load, false) AND p_binding IS DISTINCT FROM binding THEN
        RETURN response || '{"code":"SNAPSHOT_INVALID"}'::jsonb;
    END IF;
    response := response || jsonb_build_object(
        'code', 'ELIGIBLE',
        'is_current', release_gate->'is_current',
        'activation_version', release_gate->'pointer_version',
        'pointer_version', (SELECT pointer_version FROM sources.active_release WHERE scope_key = p_scope),
        'review_generation', coalesce((SELECT generation FROM rules.rule_scope_generation WHERE scope_key = p_scope), 0)
    );
    IF p_load THEN
        response := response || jsonb_build_object('binding', binding, 'manifest', version.manifest);
    END IF;
    RETURN response;
END
$$;
-- +goose StatementEnd

REVOKE ALL ON FUNCTION rules.read_evaluation_pin_v1(text, uuid, uuid, text, uuid, uuid, text, text, boolean, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION rules.read_evaluation_pin_v1(text, uuid, uuid, text, uuid, uuid, text, text, boolean, jsonb) TO curbos_rule_reader;

-- +goose Down
DROP FUNCTION rules.read_evaluation_pin_v1(text, uuid, uuid, text, uuid, uuid, text, text, boolean, jsonb);
