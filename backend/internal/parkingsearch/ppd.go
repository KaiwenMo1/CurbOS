package parkingsearch

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"os"
	"regexp"
	"time"

	"github.com/jackc/pgx/v5"
)

const permitDistrictLimit = 4 << 20

var permitDistrictID = regexp.MustCompile(`^[1-9][0-9]{0,3}$`)

type permitDistrictRecord struct {
	ID       string          `json:"id"`
	Geometry json.RawMessage `json:"geometry"`
}

type permitDistrictOverlay struct {
	Version      int                    `json:"version"`
	SourceSHA256 string                 `json:"sourceSHA256"`
	SourceAsOf   string                 `json:"sourceAsOf"`
	Records      []permitDistrictRecord `json:"records"`
	digest       string
}

// AttachPermitDistricts admits a pinned private copy of the historical LADOT
// district boundaries. District membership alone conveys no rule about a curb.
func (c *Corpus) AttachPermitDistricts(path, digest string) error {
	if c.Kind != "REAL_SOURCE" || !shaPattern.MatchString(digest) {
		return errCorpus
	}
	info, err := os.Lstat(path)
	if err != nil || !info.Mode().IsRegular() || info.Mode().Perm()&0o077 != 0 || info.Size() > permitDistrictLimit {
		return errCorpus
	}
	file, err := os.Open(path)
	if err != nil {
		return errCorpus
	}
	defer file.Close()
	body, err := io.ReadAll(io.LimitReader(file, permitDistrictLimit+1))
	sum := sha256.Sum256(body)
	if err != nil || len(body) > permitDistrictLimit || hex.EncodeToString(sum[:]) != digest {
		return errCorpus
	}
	overlay := permitDistrictOverlay{digest: digest}
	if decodeJSON(bytes.NewReader(body), &overlay) != nil || overlay.Version != 1 ||
		!shaPattern.MatchString(overlay.SourceSHA256) || len(overlay.Records) == 0 || len(overlay.Records) >= 1000 {
		return errCorpus
	}
	if _, err := time.Parse(time.RFC3339, overlay.SourceAsOf); err != nil {
		return errCorpus
	}
	for _, row := range overlay.Records {
		if !permitDistrictID.MatchString(row.ID) {
			return errCorpus
		}
	}
	c.ppd = &overlay
	return nil
}

func stagePermitDistricts(ctx context.Context, tx pgx.Tx, overlay *permitDistrictOverlay) error {
	if _, err := tx.Exec(ctx, `CREATE TEMP TABLE private_permit_districts (
		id text NOT NULL,
		area public.geometry(MultiPolygon,4326) NOT NULL
	);
	CREATE INDEX ON private_permit_districts USING gist (area);`); err != nil {
		return err
	}
	var batch pgx.Batch
	for _, row := range overlay.Records {
		batch.Queue(`INSERT INTO pg_temp.private_permit_districts
			SELECT $1, area FROM (SELECT public.ST_SetSRID(public.ST_GeomFromGeoJSON($2::text),4326) AS area) AS source
			WHERE public.ST_GeometryType(area) = 'ST_MultiPolygon' AND NOT public.ST_IsEmpty(area)
			AND public.ST_IsValid(area, 0) AND public.ST_XMin(area) > -119 AND public.ST_XMax(area) < -117
			AND public.ST_YMin(area) > 33 AND public.ST_YMax(area) < 35`, row.ID, string(row.Geometry))
	}
	return tx.SendBatch(ctx, &batch).Close()
}

func attachPermitDistricts(ctx context.Context, tx pgx.Tx, candidates []Candidate) error {
	curbs := make([]string, 0, len(candidates))
	meters := make([]string, 0, len(candidates))
	lon, lat := make([]float64, 0, len(candidates)), make([]float64, 0, len(candidates))
	for _, row := range candidates {
		switch row.Kind {
		case curbSegment, osmCurb:
			curbs = append(curbs, row.ID)
		case meterSpace:
			meters = append(meters, row.ID)
			lon, lat = append(lon, row.Meter.Point[0]), append(lat, row.Meter.Point[1])
		}
	}
	rows, err := tx.Query(ctx, `WITH selected AS (
		SELECT id, line::public.geometry AS shape FROM pg_temp.private_search_zones WHERE id=ANY($1)
		UNION ALL
		SELECT id, public.ST_SetSRID(public.ST_MakePoint(lon,lat),4326) FROM unnest($2::text[],$3::float8[],$4::float8[]) AS meters(id,lon,lat)
	)
	SELECT s.id, string_agg(DISTINCT ('PPD ' || d.id), ', ' ORDER BY ('PPD ' || d.id))
	FROM selected s JOIN pg_temp.private_permit_districts d ON public.ST_Intersects(d.area, s.shape)
	GROUP BY s.id`, curbs, meters, lon, lat)
	if err != nil {
		return err
	}
	hints := make(map[string]string)
	var id, name string
	if _, err := pgx.ForEachRow(rows, []any{&id, &name}, func() error {
		hints[id] = name
		return nil
	}); err != nil {
		return err
	}
	for i := range candidates {
		candidates[i].PermitDistrict = hints[candidates[i].ID]
	}
	return nil
}
