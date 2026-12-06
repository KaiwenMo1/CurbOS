-- +goose Up
-- +goose StatementBegin
DO $$
DECLARE
    capability text;
BEGIN
    FOREACH capability IN ARRAY ARRAY[
        'curbos_rule_writer', 'curbos_rule_reviewer', 'curbos_rule_revoker', 'curbos_rule_reader'
    ] LOOP
        IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = capability) THEN
            EXECUTE format('CREATE ROLE %I NOLOGIN', capability);
        END IF;
        IF EXISTS (
            SELECT FROM pg_roles r WHERE r.rolname = capability AND
                (r.rolcanlogin OR r.rolsuper OR r.rolcreaterole OR r.rolcreatedb
                 OR r.rolbypassrls OR r.rolreplication
                 OR EXISTS (SELECT FROM pg_auth_members m WHERE m.member = r.oid))
        ) THEN
            RAISE EXCEPTION 'Unsafe rule evidence capability: %', capability;
        END IF;
    END LOOP;
END
$$;
-- +goose StatementEnd

CREATE TABLE rules.rule_set_version (
    rule_set_id uuid PRIMARY KEY,
    scope_key text NOT NULL,
    release_id uuid NOT NULL,
    batch_id uuid NOT NULL,
    source_zone_id text NOT NULL,
    manifest_version text NOT NULL CHECK (btrim(manifest_version) <> ''),
    codec_version smallint NOT NULL CHECK (codec_version = 1),
    manifest_sha256 text NOT NULL CHECK (manifest_sha256 ~ '^[0-9a-f]{64}$'),
    manifest jsonb NOT NULL CHECK (jsonb_typeof(manifest) = 'object'),
    registered_by name NOT NULL DEFAULT session_user,
    UNIQUE (rule_set_id, batch_id),
    UNIQUE (rule_set_id, manifest_sha256),
    UNIQUE (scope_key, release_id, source_zone_id, manifest_version),
    FOREIGN KEY (scope_key, release_id) REFERENCES sources.dataset_release(scope_key, release_id),
    FOREIGN KEY (batch_id, release_id) REFERENCES sources.dataset_release(batch_id, release_id),
    FOREIGN KEY (release_id, source_zone_id) REFERENCES geo.release_curb_zone(release_id, source_zone_id)
);

CREATE TABLE rules.rule_set_evidence (
    rule_set_id uuid NOT NULL,
    batch_id uuid NOT NULL,
    evidence_ref text NOT NULL CHECK (btrim(evidence_ref) <> ''),
    record_locator text NOT NULL CHECK (btrim(record_locator) <> ''),
    component_role text NOT NULL,
    artifact_id uuid NOT NULL,
    PRIMARY KEY (rule_set_id, evidence_ref),
    FOREIGN KEY (rule_set_id, batch_id) REFERENCES rules.rule_set_version(rule_set_id, batch_id),
    FOREIGN KEY (batch_id, component_role, artifact_id)
        REFERENCES sources.import_artifact(batch_id, component_role, artifact_id)
);

CREATE TABLE rules.rule_set_review (
    review_id uuid PRIMARY KEY,
    rule_set_id uuid NOT NULL,
    manifest_sha256 text NOT NULL,
    authority text NOT NULL CHECK (btrim(authority) <> ''),
    reviewer name NOT NULL DEFAULT session_user,
    -- Canonical fixed-width UTC strings retain nanoseconds. A PostgreSQL
    -- timestamptz column would round the attestation's validity endpoints.
    valid_from text COLLATE "C" NOT NULL CHECK (
        valid_from ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{9}Z$'),
    valid_until text COLLATE "C" NOT NULL CHECK (
        valid_until ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{9}Z$'),
    CHECK (valid_from < valid_until),
    FOREIGN KEY (rule_set_id, manifest_sha256)
        REFERENCES rules.rule_set_version(rule_set_id, manifest_sha256)
);

CREATE TABLE rules.rule_review_revocation (
    review_id uuid PRIMARY KEY REFERENCES rules.rule_set_review,
    revoked_by name NOT NULL DEFAULT session_user,
    revoked_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

-- No row means generation zero. The committed count only increases because
-- revocation is a one-way insert. Exact dependency checks are still required.
CREATE VIEW rules.rule_scope_generation AS
SELECT v.scope_key, count(*) AS generation
FROM rules.rule_review_revocation x
JOIN rules.rule_set_review r USING (review_id)
JOIN rules.rule_set_version v USING (rule_set_id)
GROUP BY v.scope_key;

-- +goose StatementBegin
DO $$
DECLARE
    relation regclass;
BEGIN
    FOREACH relation IN ARRAY ARRAY[
        'rules.rule_set_version'::regclass, 'rules.rule_set_evidence'::regclass,
        'rules.rule_set_review'::regclass, 'rules.rule_review_revocation'::regclass
    ] LOOP
        EXECUTE format(
            'CREATE TRIGGER immutable_row BEFORE UPDATE OR DELETE ON %s
             FOR EACH ROW EXECUTE FUNCTION publication.deny_mutation()', relation);
        EXECUTE format(
            'CREATE TRIGGER immutable_truncate BEFORE TRUNCATE ON %s
             FOR EACH STATEMENT EXECUTE FUNCTION publication.deny_mutation()', relation);
    END LOOP;
END
$$;

CREATE FUNCTION rules.store_rule_set_v1(
    p_id uuid, p_scope text, p_release uuid, p_batch uuid, p_zone text,
    p_digest text, p_body text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    body jsonb;
    expected_target jsonb;
    lineage jsonb;
    cite jsonb;
    linked sources.import_artifact%ROWTYPE;
BEGIN
    PERFORM publication.require_role('curbos_rule_writer');
    IF p_body IS NULL OR octet_length(p_body) > 1048576 OR p_body IS NOT JSON OBJECT WITH UNIQUE KEYS
       OR p_digest IS DISTINCT FROM encode(sha256(convert_to(p_body, 'UTF8')), 'hex') THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'INVALID_RULE_MANIFEST_ENCODING';
    END IF;
    body := p_body::jsonb;
    IF (SELECT array_agg(key ORDER BY key COLLATE "C") FROM jsonb_object_keys(body) AS k(key))
       IS DISTINCT FROM ARRAY[
        'Calendar','CalendarBinding','Coverage','Exclusions','Exemptions','Permits',
        'Precedence','ReviewAuthority','Rules','Target','Timezone','TimezoneBinding','Vehicle','Version'
       ]::text[]
       OR jsonb_typeof(body->'Version') IS DISTINCT FROM 'string'
       OR jsonb_typeof(body->'ReviewAuthority') IS DISTINCT FROM 'string'
       OR btrim(body->>'ReviewAuthority') = '' THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'INVALID_RULE_MANIFEST_FIELDS';
    END IF;

    SELECT e.lineage, jsonb_build_object(
        'Resource', z.source_zone_id, 'Geometry', z.geometry_sha256,
        'Orientation', z.road_reference || ':zone-order-v1', 'Jurisdiction', r.scope_key,
        'Side', CASE z.street_side WHEN 'LEFT' THEN 1 WHEN 'RIGHT' THEN 2 END
    ) INTO lineage, expected_target
    FROM sources.dataset_release r
    JOIN geo.release_curb_zone z USING (release_id)
    JOIN publication.release_evidence e USING (release_id)
    JOIN publication.release_verification v USING (release_id)
    JOIN publication.release_approval a USING (release_id)
    WHERE (r.scope_key, r.release_id, r.batch_id, z.source_zone_id) = (p_scope, p_release, p_batch, p_zone)
      AND r.status = 'FROZEN' AND z.street_side IN ('LEFT', 'RIGHT')
      AND nullif(btrim(z.road_reference), '') IS NOT NULL;
    IF NOT FOUND OR (body->'Target') IS DISTINCT FROM expected_target THEN
        RAISE EXCEPTION USING ERRCODE = '23503', MESSAGE = 'RULE_TARGET_LINEAGE_MISMATCH';
    END IF;
    PERFORM publication.check_synthetic_gates(p_release);

    INSERT INTO rules.rule_set_version (
        rule_set_id, scope_key, release_id, batch_id, source_zone_id, manifest_version,
        codec_version, manifest_sha256, manifest
    ) VALUES (p_id, p_scope, p_release, p_batch, p_zone, body->>'Version', 1, p_digest, body);

    -- Only ReviewedEvidence objects name source artifacts. Vehicle, permit and
    -- calendar fixture references remain inside the typed, digested manifest.
    FOR cite IN
        SELECT DISTINCT jsonb_build_object(
            'Ref', item->'Ref', 'Batch', item->'Batch', 'Dataset', item->'Dataset',
            'ArtifactSHA256', item->'ArtifactSHA256', 'Locator', item->'Locator'
        )
        FROM (
            SELECT item FROM jsonb_path_query(body, '$.Rules[*].Evidence') AS q(item)
            UNION ALL SELECT item FROM jsonb_path_query(body, '$.Coverage[*].Evidence') AS q(item)
            UNION ALL SELECT item FROM jsonb_path_query(body, '$.Exclusions[*].Source') AS q(item)
            UNION ALL SELECT item FROM jsonb_path_query(body, '$.Exclusions[*].Disposition') AS q(item)
                WHERE jsonb_typeof(item) <> 'null'
            UNION ALL SELECT item FROM jsonb_path_query(body, '$.Exemptions[*].Evidence') AS q(item)
            UNION ALL SELECT item FROM jsonb_path_query(body, '$.Precedence[*].Evidence') AS q(item)
        ) AS citations
    LOOP
        SELECT j.* INTO linked
        FROM sources.import_artifact j JOIN sources.raw_artifact a USING (artifact_id)
        WHERE j.batch_id = p_batch AND j.component_role = a.component_role
          AND cite->>'Batch' = j.batch_id::text AND cite->>'Dataset' = a.dataset_id::text
          AND cite->>'Dataset' = lineage->>'dataset_id'
          AND j.artifact_id::text = lineage->'artifacts'->j.component_role->>'artifact_id'
          AND (cite->'ArtifactSHA256') = to_jsonb(ARRAY(
              SELECT get_byte(decode(a.content_sha256, 'hex'), n) FROM generate_series(0, 31) AS n
          ));
        IF NOT FOUND THEN
            RAISE EXCEPTION USING ERRCODE = '23503', MESSAGE = 'RULE_EVIDENCE_LINEAGE_MISMATCH';
        END IF;
        INSERT INTO rules.rule_set_evidence
            (rule_set_id, batch_id, evidence_ref, record_locator, component_role, artifact_id)
        VALUES (p_id, p_batch, cite->>'Ref', cite->>'Locator', linked.component_role, linked.artifact_id);
    END LOOP;
END
$$;

CREATE FUNCTION rules.attest_rule_set_v1(
    p_review uuid, p_id uuid, p_digest text, p_from text, p_until text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    rule_set rules.rule_set_version%ROWTYPE;
BEGIN
    PERFORM publication.require_role('curbos_rule_reviewer');
    SELECT * INTO rule_set FROM rules.rule_set_version WHERE rule_set_id = p_id;
    IF NOT FOUND OR rule_set.manifest_sha256 IS DISTINCT FROM p_digest THEN
        RAISE EXCEPTION USING ERRCODE = '23503', MESSAGE = 'RULE_REVIEW_DIGEST_MISMATCH';
    END IF;
    IF rule_set.registered_by = session_user OR pg_has_role(session_user, 'curbos_rule_writer', 'MEMBER') THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'INDEPENDENT_RULE_REVIEW_REQUIRED';
    END IF;
    -- Also reject invalid dates without rounding the retained fractional part.
    PERFORM left(p_from, 19)::timestamp, left(p_until, 19)::timestamp;
    INSERT INTO rules.rule_set_review (
        review_id, rule_set_id, manifest_sha256, authority, valid_from, valid_until
    ) VALUES (p_review, p_id, p_digest, rule_set.manifest->>'ReviewAuthority', p_from, p_until);
END
$$;

CREATE FUNCTION rules.revoke_rule_review(p_review uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    PERFORM publication.require_role('curbos_rule_revoker');
    IF pg_has_role(session_user, 'curbos_rule_writer', 'MEMBER')
       OR pg_has_role(session_user, 'curbos_rule_reviewer', 'MEMBER') THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'INDEPENDENT_RULE_REVOCATION_REQUIRED';
    END IF;
    INSERT INTO rules.rule_review_revocation (review_id) VALUES (p_review);
END
$$;
-- +goose StatementEnd

REVOKE ALL ON rules.rule_set_version, rules.rule_set_evidence, rules.rule_set_review,
    rules.rule_review_revocation, rules.rule_scope_generation FROM PUBLIC;
REVOKE ALL ON FUNCTION rules.store_rule_set_v1(uuid, text, uuid, uuid, text, text, text),
    rules.attest_rule_set_v1(uuid, uuid, text, text, text), rules.revoke_rule_review(uuid) FROM PUBLIC;
GRANT USAGE ON SCHEMA rules TO curbos_rule_writer, curbos_rule_reviewer, curbos_rule_revoker, curbos_rule_reader;
GRANT EXECUTE ON FUNCTION rules.store_rule_set_v1(uuid, text, uuid, uuid, text, text, text) TO curbos_rule_writer;
GRANT EXECUTE ON FUNCTION rules.attest_rule_set_v1(uuid, uuid, text, text, text) TO curbos_rule_reviewer;
GRANT EXECUTE ON FUNCTION rules.revoke_rule_review(uuid) TO curbos_rule_revoker;
GRANT SELECT ON rules.rule_set_version, rules.rule_set_evidence TO curbos_rule_reviewer, curbos_rule_reader;
GRANT SELECT ON rules.rule_set_review, rules.rule_review_revocation, rules.rule_scope_generation TO curbos_rule_reader;

-- +goose Down
DROP VIEW rules.rule_scope_generation;
DROP FUNCTION rules.revoke_rule_review(uuid);
DROP FUNCTION rules.attest_rule_set_v1(uuid, uuid, text, text, text);
DROP FUNCTION rules.store_rule_set_v1(uuid, text, uuid, uuid, text, text, text);
DROP TABLE rules.rule_review_revocation, rules.rule_set_review, rules.rule_set_evidence, rules.rule_set_version;
REVOKE USAGE ON SCHEMA rules FROM curbos_rule_writer, curbos_rule_reviewer, curbos_rule_revoker, curbos_rule_reader;
-- Capability identities are cluster-wide and may be shared by test databases.
