-- Expose only the standard API schemas. The private schema remains non-exposed.
-- Table-level grants and RLS continue to control every public object.
alter role authenticator set pgrst.db_schemas = 'public, storage, graphql_public';
notify pgrst, 'reload config';
