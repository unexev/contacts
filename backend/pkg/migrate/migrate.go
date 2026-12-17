package migrate

import (
	"context"
	"embed"

	"github.com/jackc/pgx/v5/pgxpool"
)

//go:embed migrations/001_init.sql migrations/002_locations.sql migrations/003_phone_metadata.sql migrations/004_location_coordinates.sql migrations/005_contact_deceased.sql migrations/006_nationalities.sql migrations/007_identity_card_country.sql migrations/008_organizations_per_user.sql migrations/009_contact_created_at.sql migrations/010_sync_and_auth_refresh.sql migrations/011_contact_photo.sql migrations/012_contact_relationship_status.sql migrations/013_auth_hardening.sql migrations/014_email_verification.sql migrations/016_partnerships.sql migrations/017_merge_case_duplicate_organizations.sql
var migrations embed.FS

func Apply(ctx context.Context, pool *pgxpool.Pool) error {
	for _, name := range []string{
		"migrations/001_init.sql",
		"migrations/002_locations.sql",
		"migrations/003_phone_metadata.sql",
		"migrations/004_location_coordinates.sql",
		"migrations/005_contact_deceased.sql",
		"migrations/006_nationalities.sql",
		"migrations/007_identity_card_country.sql",
		"migrations/008_organizations_per_user.sql",
		"migrations/009_contact_created_at.sql",
		"migrations/010_sync_and_auth_refresh.sql",
		"migrations/011_contact_photo.sql",
		"migrations/012_contact_relationship_status.sql",
		"migrations/013_auth_hardening.sql",
		"migrations/014_email_verification.sql",
		"migrations/016_partnerships.sql",
		"migrations/017_merge_case_duplicate_organizations.sql",
	} {
		sql, err := migrations.ReadFile(name)
		if err != nil {
			return err
		}
		if _, err := pool.Exec(ctx, string(sql)); err != nil {
			return err
		}
	}
	return nil
}
