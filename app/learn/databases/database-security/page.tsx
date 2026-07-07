import type { Metadata } from 'next';

import { CompareTable } from '@/components/features/learn/compare-table';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { PracticeLab } from '@/components/features/learn/practice-lab';
import { Quiz } from '@/components/features/learn/quiz';
import { TxnLab } from '@/components/features/learn/txn-lab';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'Database Security',
  description:
    'Roles, privileges, Row-Level Security, pg_hba.conf, TLS, encryption and auditing — build the layers that limit the blast radius when something leaks.',
};

export default function DatabaseSecurityPage() {
  return (
    <article>
      <LessonHeader
        section="Databases · 16"
        title="Database Security"
        intro="One day a credential will leak, a query will be injected, or a laptop with a backup on it will be stolen. Database security isn't about preventing that day — it's about making sure that when it comes, the attacker gets one tenant's rows instead of your whole database. This lesson builds that blast-radius containment layer by layer."
      />

      <ConceptBlock title="The threat model — know what each defense stops">
        <p>
          Before configuring anything, name the attacks. <strong>Leaked app credentials</strong>{' '}
          (the most common breach): a password in a committed config file or exposed env var gives
          the attacker everything the app has — so the app role must have as little as possible.
          Least privilege is the defense. <strong>SQL injection</strong>: attacker-controlled input
          becomes SQL; parameterized queries stop it at the app layer, but a role that can&apos;t
          DROP or read other schemas, plus Row-Level Security, bounds the damage when the app layer
          fails. <strong>Insider access</strong>: a developer with a shared superuser login reads
          PII they never needed — role separation and pgaudit logging are the defense.{' '}
          <strong>Backups on laptops</strong>: a dump file contains everything in plaintext unless
          you encrypt at rest. Notice the pattern: no single defense covers every threat. Security
          is layers, and each layer assumes the one above it already failed.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Roles and users — the LOGIN attribute is the only difference">
        <p>
          In Postgres, <code>CREATE USER</code> is just <code>CREATE ROLE ... WITH LOGIN</code>. A
          role <em>without</em> LOGIN can&apos;t connect — it&apos;s a group: a named bundle of
          permissions you grant to login users. The production pattern is three group roles, each
          for one job:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`-- Group roles: permission sets, no LOGIN
CREATE ROLE readonly_role  NOSUPERUSER NOCREATEDB NOCREATEROLE;  -- analytics, reporting
CREATE ROLE app_role       NOSUPERUSER NOCREATEDB NOCREATEROLE;  -- the running app (most restricted)
CREATE ROLE migration_role NOSUPERUSER NOCREATEDB NOCREATEROLE;  -- schema changes, deploy-time only

-- Login users inherit from the groups
CREATE USER app_user       WITH PASSWORD '...' CONNECTION LIMIT 50;
CREATE USER analytics_user WITH PASSWORD '...' CONNECTION LIMIT 10;
CREATE USER migration_user WITH PASSWORD '...' CONNECTION LIMIT 3;

GRANT app_role       TO app_user;
GRANT readonly_role  TO analytics_user;
GRANT migration_role TO migration_user;`}</pre>
        <p>
          The rule that matters most: <strong>the app user must never be superuser</strong>.
          Superuser bypasses every permission check, every RLS policy, every column grant. The
          classic incident: a team ships with <code>DATABASE_URL</code> pointing at the postgres
          superuser &quot;just for now.&quot; The URL ends up in a <code>.env</code> file committed
          to a public GitHub repo. A scanner bot finds it within hours, connects, and — because
          superuser can create anything — installs a <code>SECURITY DEFINER</code> function owned by
          a privileged role: a backdoor that keeps working even after the team rotates the password,
          because the function itself carries the owner&apos;s privileges to whoever calls it. With
          a least-privilege <code>app_role</code>, the same leak yields CRUD on a few tables and
          nothing persistent.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Privileges — GRANT exactly what the app needs">
        <p>
          Privileges attach to objects. The complete least-privilege set for an app role is four
          verbs on its tables plus sequence access (INSERTs need the sequence behind <code>id</code>
          ):
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE users, orders TO app_role;
GRANT USAGE, SELECT ON SEQUENCE users_id_seq, orders_id_seq TO app_role;
GRANT SELECT ON TABLE users, orders TO readonly_role;

-- Migration role gets DDL power:
GRANT ALL ON ALL TABLES IN SCHEMA public TO migration_role;
GRANT CREATE ON SCHEMA public TO migration_role;`}</pre>
        <p>
          Now the classic production bug: you deploy a migration that creates a new table.
          Deployment succeeds, and minutes later the app starts throwing{' '}
          <code>permission denied for table notifications</code>. Why? Grants apply to objects that{' '}
          <em>exist at GRANT time</em>. The new table is owned by <code>migration_user</code>, and{' '}
          <code>app_role</code> was never granted anything on it. The fix is{' '}
          <strong>default privileges</strong> — a standing instruction applied to every future table
          a role creates:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`ALTER DEFAULT PRIVILEGES FOR ROLE migration_user IN SCHEMA public
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_role;
ALTER DEFAULT PRIVILEGES FOR ROLE migration_user IN SCHEMA public
    GRANT USAGE, SELECT ON SEQUENCES TO app_role;
ALTER DEFAULT PRIVILEGES FOR ROLE migration_user IN SCHEMA public
    GRANT SELECT ON TABLES TO readonly_role;`}</pre>
        <p>
          Privileges can also go <strong>column-level</strong>. If <code>users</code> carries an{' '}
          <code>ssn</code> column, the analytics role doesn&apos;t need it:{' '}
          <code>REVOKE SELECT ON users FROM readonly_role;</code> then{' '}
          <code>GRANT SELECT (id, email, created_at) ON users TO readonly_role;</code> — a{' '}
          <code>SELECT *</code> from that role now fails, and a SELECT naming <code>ssn</code> gets
          permission denied. Finally, the <strong>public-schema gotcha</strong>: historically
          Postgres granted CREATE on the <code>public</code> schema to every authenticated user, so
          your &quot;read-only&quot; intern account could create tables and functions — a privilege
          escalation vector (fixed by default only in Postgres 15+). Harden it explicitly:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE CONNECT ON DATABASE mydb FROM PUBLIC;
GRANT CONNECT ON DATABASE mydb TO app_role, readonly_role, migration_role;
GRANT USAGE ON SCHEMA public TO app_role, readonly_role;`}</pre>
        <p>
          One more subtlety: grants don&apos;t restrain the <strong>table owner</strong> — the owner
          can always ALTER and DROP its own tables. Make <code>migration_user</code> the owner,
          never the app user.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Row-Level Security — the database filters rows itself">
        <p>
          Everything so far controls access to <em>tables</em>. RLS controls access to <em>rows</em>
          . With RLS enabled, the database injects a policy filter into every query against the
          table — even a query with no WHERE clause at all. That last property is the whole point:
          RLS catches the bug where a developer forgets the tenant filter.
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
-- RLS on + no policies = zero rows visible (except owner/superuser)

CREATE POLICY tenant_isolation ON orders
    FOR ALL TO app_role
    USING      (tenant_id = current_setting('app.tenant_id')::integer)   -- filters reads
    WITH CHECK (tenant_id = current_setting('app.tenant_id')::integer);  -- validates writes

-- Table owners bypass RLS unless you force it:
ALTER TABLE orders FORCE ROW LEVEL SECURITY;

-- Policy columns must be indexed or every query becomes a scan:
CREATE INDEX idx_orders_tenant ON orders (tenant_id);`}</pre>
        <p>
          The policy reads <code>current_setting(&apos;app.tenant_id&apos;)</code> — a custom GUC
          your app sets per request. In a multi-tenant Django SaaS, a middleware does it before any
          query runs:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`class TenantRLSMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if request.user.is_authenticated:
            with connection.cursor() as cursor:
                cursor.execute(
                    "SELECT set_config('app.tenant_id', %s, FALSE)",
                    [str(request.user.tenant_id)],
                )
                # With transaction-mode pooling (PgBouncer), use TRUE
                # (SET LOCAL semantics) so the setting can't leak
                # across pooled connections.
        return self.get_response(request)`}</pre>
        <p>
          Step through two tenants sharing one table — and watch RLS absorb a forgotten WHERE
          clause:
        </p>
      </ConceptBlock>

      <TxnLab
        title="RLS tenant isolation — two connections, one table"
        sessionA="Tenant 1 connection"
        sessionB="Tenant 2 connection"
        initialState="orders: (1, tenant 1, 'kindle'), (2, tenant 2, 'echo') — RLS policy: tenant_id = current_setting('app.tenant_id')"
        steps={[
          {
            session: 'A',
            sql: "SET app.tenant_id = '1';",
            note: 'The middleware sets the tenant context for this connection — the value the policy will read via current_setting().',
          },
          {
            session: 'A',
            sql: 'SELECT * FROM orders;',
            result: "1 row: (1, tenant 1, 'kindle')",
            note: "No WHERE clause in the query — yet only tenant 1's row comes back. The policy filter was injected by the database before the query touched any rows.",
            tone: 'accent',
          },
          {
            session: 'B',
            sql: "SET app.tenant_id = '2';",
            note: 'A different connection, serving a request for tenant 2, sets its own context.',
          },
          {
            session: 'B',
            sql: 'SELECT * FROM orders;',
            result: "1 row: (2, tenant 2, 'echo')",
            note: "Same table, same query, different tenant context — a completely different result set. Neither connection can see or even count the other tenant's rows.",
          },
          {
            session: 'A',
            sql: "UPDATE orders SET item = 'refunded';",
            result: 'UPDATE 1',
            note: "A developer shipped an UPDATE with a forgotten WHERE clause. Without RLS this rewrites every row for every tenant. With RLS the policy scopes the UPDATE: exactly one row — tenant 1's own — was touched. RLS just saved production.",
            tone: 'warn',
          },
          {
            session: 'B',
            sql: 'SELECT * FROM orders;',
            result: "1 row: (2, tenant 2, 'echo') — unchanged",
            note: "Tenant 2's data is untouched. This is why RLS is the defense of last resort in multi-tenant systems: it converts an application bug into a single-tenant incident instead of a company-ending breach.",
            tone: 'accent',
          },
        ]}
      />

      <ConceptBlock title="pg_hba.conf — who may connect, and how they prove it">
        <p>
          Before privileges even matter, a client has to get in the door. <code>pg_hba.conf</code>{' '}
          (host-based authentication) decides who can connect and which authentication method they
          must pass — it says nothing about what they can do afterwards. Each line is{' '}
          <code>TYPE DATABASE USER ADDRESS METHOD</code>, and Postgres matches{' '}
          <strong>top-down, first match wins</strong> — order is load-bearing:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`# TYPE   DATABASE     USER              ADDRESS         METHOD
local    all          postgres                          peer
hostssl  mydb         app_user          10.0.1.0/24     scram-sha-256
hostssl  mydb         analytics_user    10.0.2.0/24     scram-sha-256
hostssl  replication  replication_user  10.0.0.0/24     scram-sha-256
host     all          all               0.0.0.0/0       reject`}</pre>
        <p>
          Read it top to bottom: local superuser via <code>peer</code> (the OS user must match the
          DB user — no password, but you must already be shelled into the server); the app only over
          SSL (<code>hostssl</code>), only from the app-server subnet, only with{' '}
          <strong>scram-sha-256</strong> — the challenge-response method that never sends the
          password itself (use it, not the legacy <code>md5</code>); a dedicated line for
          replication connections (the pseudo-database <code>replication</code> must be matched
          explicitly); and a final deny-all <code>reject</code>. Never <code>trust</code> in
          production — it means &quot;anyone matching this line is in, no password asked.&quot; If
          the deny-all line were <em>first</em>, nobody could connect at all — that&apos;s how
          literally the top-down matching works. Reload after edits:{' '}
          <code>SELECT pg_reload_conf();</code>
        </p>
      </ConceptBlock>

      <ConceptBlock title="TLS — encrypt the wire, verify the server">
        <p>
          <code>hostssl</code> lines require SSL, but the server has to offer it: set{' '}
          <code>ssl = on</code> in <code>postgresql.conf</code> with a cert and key, and{' '}
          <code>ssl_min_protocol_version = &apos;TLSv1.2&apos;</code>. The client side is where
          teams get a false sense of safety: <code>sslmode</code> has levels, and most of them
          verify less than you think.
        </p>
      </ConceptBlock>

      <CompareTable
        caption="sslmode levels — what each actually verifies"
        columns={['Mode', 'What it verifies', 'Stops which attack']}
        rows={[
          [
            'require',
            'Connection is encrypted — but ANY certificate is accepted, even a self-signed one from an impostor',
            'Passive eavesdropping only; a MITM presenting its own cert walks right through',
          ],
          [
            'verify-ca',
            'Encrypted + server certificate is signed by a CA you trust (sslrootcert)',
            'MITM with a random cert — but not an attacker holding a valid cert for a different host',
          ],
          [
            'verify-full',
            'Encrypted + trusted CA + certificate hostname matches the host you dialed',
            'Full MITM protection — the only mode that proves you reached YOUR server',
          ],
        ]}
      />

      <ConceptBlock title="Wiring sslmode into Django">
        <p>
          <code>disable</code>, <code>allow</code> and <code>prefer</code> have no place in
          production — <code>prefer</code> silently falls back to plaintext if SSL negotiation
          fails, which is exactly the failure an attacker would induce. Use <code>verify-full</code>{' '}
          and ship the CA cert with the app:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`# settings.py
DATABASES['default']['OPTIONS'] = {
    'sslmode': 'verify-full',
    'sslrootcert': '/etc/ssl/certs/db-ca.crt',
}

# or via DATABASE_URL (dj-database-url):
DATABASE_URL=postgresql://app_user:pass@db.example.com/mydb?sslmode=verify-full`}</pre>
      </ConceptBlock>

      <ConceptBlock title="Encryption at rest — the stolen-backup defense">
        <p>
          TLS protects data in motion; encryption at rest protects the bytes on disk — against
          stolen volumes, backup files copied off the server, and cloud-provider access to raw
          storage. It does <strong>not</strong> protect against leaked credentials: a valid login
          reads decrypted data through a normal connection. Two layers: (1){' '}
          <strong>disk/volume encryption</strong> — one checkbox on RDS (AES-256), LUKS self-hosted;
          Postgres has no built-in full-database encryption, so this is the baseline. (2){' '}
          <strong>pgcrypto column-level encryption</strong> for the highest-value PII, so even
          someone with table SELECT sees ciphertext without the key:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`CREATE EXTENSION pgcrypto;

INSERT INTO users (email, ssn_encrypted) VALUES (
  'user@example.com',
  pgp_sym_encrypt('123-45-6789', current_setting('app.encryption_key'))
);

SELECT pgp_sym_decrypt(ssn_encrypted::bytea,
       current_setting('app.encryption_key')) AS ssn
FROM users WHERE id = 42;`}</pre>
        <p>
          The key comes from the environment or a secrets manager (Vault, AWS Secrets Manager) and
          is set per connection with <code>set_config</code> — <strong>never hardcoded</strong>, or
          the encryption is theater: the key would sit in the same repo as the code, and leak with
          it.
        </p>
      </ConceptBlock>

      <ConceptBlock title="SQL injection — the database layer of defense in depth">
        <p>
          The anatomy of the classic attack: your code builds{' '}
          <code>f&quot;SELECT * FROM users WHERE email = &apos;{'{user_input}'}&apos;&quot;</code>{' '}
          and the attacker submits <code>&apos; OR &apos;1&apos;=&apos;1</code>. The final SQL
          becomes <code>WHERE email = &apos;&apos; OR &apos;1&apos;=&apos;1&apos;</code> — a
          condition that is true for every row. The attacker just turned an email lookup into a full
          table dump. The fix is <strong>parameterized queries, always</strong>:{' '}
          <code>cursor.execute(&quot;... WHERE email = %s&quot;, [user_input])</code> — the value
          travels separately from the SQL and can never change its structure. The Django ORM
          parameterizes everything by default, which is why injection is rare in Django apps — but{' '}
          <code>.raw()</code>, <code>.extra()</code>, and any string-formatted SQL you feed a cursor
          reopen the hole instantly. The database-layer part: even when injection succeeds, least
          privilege bounds the damage. <code>DROP TABLE users</code> — permission denied,{' '}
          <code>app_role</code> has no DDL. <code>SELECT * FROM pg_shadow</code> — permission
          denied, superuser-only. <code>SELECT * FROM orders</code> with the injected always-true
          condition — RLS still filters it to the current tenant. The injection that would have
          dumped your database dumps one tenant&apos;s order list.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Auditing — pgaudit and log hygiene">
        <p>
          When something does go wrong, you need to answer &quot;who read what, when?&quot; —
          Postgres&apos;s default logs can&apos;t. <strong>pgaudit</strong> adds statement-level
          audit logging, configured by class: <code>read</code> (SELECT/COPY FROM),{' '}
          <code>write</code> (INSERT/UPDATE/DELETE/TRUNCATE), <code>ddl</code> (CREATE/ALTER/DROP),{' '}
          <code>role</code> (GRANT/REVOKE and role changes). For PCI-DSS or HIPAA compliance,
          auditors expect exactly this trail:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`# postgresql.conf
shared_preload_libraries = 'pgaudit'
pgaudit.log = 'read, write, ddl, role'
pgaudit.log_relation = on

# baseline log hygiene (even without pgaudit):
log_connections = on
log_disconnections = on
log_min_duration_statement = 1000   # queries > 1s`}</pre>
        <p>
          Be deliberate with <code>pgaudit.log_parameter</code>: it records the actual values in
          parameterized queries — great for forensics, but it can copy PII into your log files,
          which then need the same protection as the database. Scope auditing to sensitive tables
          via an audit role (<code>pgaudit.role</code>) rather than logging every SELECT in a busy
          OLTP system.
        </p>
      </ConceptBlock>

      <KeyTakeaways
        points={[
          'Threats map to defenses: leaked credentials → least privilege; injection → parameterized queries + limited role + RLS; insiders → role separation + pgaudit; stolen backups → encryption at rest. Every layer assumes the previous one failed.',
          'Roles vs users is just LOGIN. Build three no-login group roles — readonly_role, app_role, migration_role — and grant them to login users. The app user is never superuser and never the table owner.',
          'GRANT applies only to existing objects: ALTER DEFAULT PRIVILEGES FOR ROLE migration_user fixes the "new table after deploy → permission denied" bug before it happens. REVOKE CREATE ON SCHEMA public FROM PUBLIC closes the classic escalation hole.',
          "RLS makes the database filter rows via CREATE POLICY ... USING (tenant_id = current_setting('app.tenant_id')): a forgotten WHERE clause becomes a one-tenant incident, not a breach. FORCE ROW LEVEL SECURITY covers table owners; index the policy column.",
          'pg_hba.conf matches top-down: scram-sha-256 always, trust never, hostssl for remote, reject as the last line. On the client, only sslmode=verify-full proves you reached your real server — require only encrypts, it never authenticates.',
          'pgaudit log classes (read/write/ddl/role) give the who-did-what trail compliance requires; keys for pgcrypto come from env/vault, never from code.',
        ]}
      />

      <PracticeLab
        title="Database security"
        intro="Run against a scratch Postgres (docker run --rm -e POSTGRES_PASSWORD=x -p 5432:5432 postgres). Connect as the postgres superuser to set things up, then use SET ROLE or separate psql sessions to test as the restricted roles — actually hitting 'permission denied' is the point."
        exercises={[
          {
            prompt:
              'Build the three-role hierarchy: create readonly_role, app_role and migration_role (no LOGIN), a login user for each, and grant the least-privilege set on a users table — including sequences and default privileges so future tables stay accessible.',
            setup:
              "CREATE TABLE users (id serial PRIMARY KEY, email text, ssn text);\nINSERT INTO users (email, ssn) VALUES ('a@x.com', '111-22-3333');",
            hint: 'Group roles have no LOGIN. app_role needs SELECT/INSERT/UPDATE/DELETE plus USAGE, SELECT on the sequence. Default privileges must be declared FOR ROLE migration_user.',
            solution:
              "CREATE ROLE readonly_role;\nCREATE ROLE app_role;\nCREATE ROLE migration_role;\n\nCREATE USER app_user WITH PASSWORD 'app_pw';\nCREATE USER analytics_user WITH PASSWORD 'ana_pw';\nCREATE USER migration_user WITH PASSWORD 'mig_pw';\nGRANT app_role TO app_user;\nGRANT readonly_role TO analytics_user;\nGRANT migration_role TO migration_user;\n\nGRANT SELECT, INSERT, UPDATE, DELETE ON users TO app_role;\nGRANT USAGE, SELECT ON SEQUENCE users_id_seq TO app_role;\nGRANT SELECT ON users TO readonly_role;\nGRANT ALL ON ALL TABLES IN SCHEMA public TO migration_role;\nGRANT CREATE ON SCHEMA public TO migration_role;\n\nALTER DEFAULT PRIVILEGES FOR ROLE migration_user IN SCHEMA public\n    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_role;\nALTER DEFAULT PRIVILEGES FOR ROLE migration_user IN SCHEMA public\n    GRANT USAGE, SELECT ON SEQUENCES TO app_role;",
            explanation:
              'The group roles carry the permission sets; the login users only carry membership. When migration_user later runs CREATE TABLE in a deploy, the default-privileges rules fire automatically and app_role can use the new table immediately — no post-deploy GRANT scramble.',
          },
          {
            prompt:
              'Verify the blast radius: SET ROLE app_role and try DROP TABLE users, then try creating a table. Both should fail. Then REVOKE CREATE ON SCHEMA public FROM PUBLIC and confirm even a fresh role with no grants cannot create objects.',
            hint: "SET ROLE app_role switches your session to that role's privileges; RESET ROLE switches back. On Postgres 14 and earlier, CREATE TABLE in public succeeds for everyone until you revoke it.",
            solution:
              'SET ROLE app_role;\nDROP TABLE users;      -- ERROR: must be owner of table users\nCREATE TABLE evil(x int);  -- succeeds on PG<=14! (public schema default)\nRESET ROLE;\nDROP TABLE IF EXISTS evil;\n\nREVOKE CREATE ON SCHEMA public FROM PUBLIC;\nSET ROLE app_role;\nCREATE TABLE evil2(x int); -- ERROR: permission denied for schema public\nRESET ROLE;',
            explanation:
              'DROP is owner-only regardless of grants — which is why the app user must never own tables. The CREATE test shows the public-schema gotcha: before Postgres 15, every authenticated role could create objects in public, a real escalation path (shadowing functions, planting SECURITY DEFINER backdoors). One REVOKE closes it.',
          },
          {
            prompt:
              'Enable RLS on a tenant table, write the tenant_isolation policy with USING and WITH CHECK, add FORCE ROW LEVEL SECURITY, then prove isolation from two sessions: each sets a different app.tenant_id and confirms it sees only its own rows — and that inserting a row for the other tenant is rejected.',
            setup:
              "CREATE TABLE orders (id serial PRIMARY KEY, tenant_id int NOT NULL, item text);\nINSERT INTO orders (tenant_id, item) VALUES (1, 'kindle'), (2, 'echo');\nGRANT SELECT, INSERT, UPDATE, DELETE ON orders TO app_role;\nGRANT USAGE, SELECT ON SEQUENCE orders_id_seq TO app_role;",
            hint: "current_setting('app.tenant_id') returns text — cast it with ::int in the policy. Remember: RLS enabled with no policy means zero visible rows.",
            solution:
              "ALTER TABLE orders ENABLE ROW LEVEL SECURITY;\nALTER TABLE orders FORCE ROW LEVEL SECURITY;\nCREATE POLICY tenant_isolation ON orders\n    FOR ALL TO app_role\n    USING      (tenant_id = current_setting('app.tenant_id')::int)\n    WITH CHECK (tenant_id = current_setting('app.tenant_id')::int);\nCREATE INDEX idx_orders_tenant ON orders (tenant_id);\n\n-- Session 1:\nSET ROLE app_role; SET app.tenant_id = '1';\nSELECT * FROM orders;                    -- only (1, 1, 'kindle')\nINSERT INTO orders (tenant_id, item) VALUES (2, 'sneaky');\n-- ERROR: new row violates row-level security policy\n\n-- Session 2:\nSET ROLE app_role; SET app.tenant_id = '2';\nSELECT * FROM orders;                    -- only (2, 2, 'echo')",
            explanation:
              'USING filters what you can read/update/delete; WITH CHECK validates what you may write — the cross-tenant INSERT dies at the policy, so even a compromised or buggy app cannot plant rows in another tenant. FORCE extends the policy to the table owner, and the index keeps the injected tenant_id filter from becoming a sequential scan on every query.',
          },
          {
            prompt:
              'Write the production pg_hba.conf for app servers living on 10.0.1.0/24: local superuser via peer, the app user over SSL with scram-sha-256, and a deny-all fallback. Then explain what happens if the reject line is moved to the top.',
            hint: 'Format: TYPE DATABASE USER ADDRESS METHOD. Remote SSL-required lines use hostssl. Matching is top-down, first match wins.',
            solution:
              '# TYPE   DATABASE  USER      ADDRESS        METHOD\nlocal    all       postgres                 peer\nhostssl  mydb      app_user  10.0.1.0/24    scram-sha-256\nhost     all       all       0.0.0.0/0      reject\n\n# reject moved first → it matches every host connection\n# before any other line is consulted: nobody can connect\n# remotely at all, including the app.',
            explanation:
              'pg_hba.conf is evaluated top-down and stops at the first matching line — the method on that line is final, even if a later line would have allowed the connection. That is why the reject rule must be last: it is the fallback for everything the specific lines above did not explicitly allow. hostssl (not host) guarantees credentials never cross the network unencrypted, and scram-sha-256 never sends the password itself.',
          },
          {
            prompt:
              "Demonstrate the injection: write a Python snippet that builds a query with an f-string, feed it the input ' OR '1'='1, show the resulting SQL and why it returns every row — then fix it with a parameterized query.",
            hint: 'Print the f-string result before executing it and read the final WHERE clause out loud.',
            solution:
              "user_input = \"' OR '1'='1\"\n\n# BROKEN — string formatting:\nquery = f\"SELECT * FROM users WHERE email = '{user_input}'\"\nprint(query)\n# SELECT * FROM users WHERE email = '' OR '1'='1'\n# → '1'='1' is true for every row: full table dump\n\n# FIXED — parameterized:\ncursor.execute(\"SELECT * FROM users WHERE email = %s\", [user_input])\n# The driver sends the value separately from the SQL;\n# it is matched literally against email and returns 0 rows.",
            explanation:
              'In the broken version the input closes the string literal and appends its own SQL — the attacker is writing your query. Parameterization keeps values out of the SQL text entirely, so no input can alter query structure. The Django ORM does this everywhere by default; the risk zone is .raw(), .extra(), and hand-built cursor SQL.',
          },
          {
            prompt:
              'Column-level access: the employees table has a salary column that the analytics team must not see. Configure readonly_role so it can SELECT everything except salary, and verify both the failure and the working query.',
            setup:
              "CREATE TABLE employees (id serial PRIMARY KEY, name text, dept text, salary int);\nINSERT INTO employees (name, dept, salary) VALUES ('amina', 'eng', 90000);",
            hint: 'Revoke table-level SELECT first, then grant SELECT on the specific column list. SELECT * will fail because it implicitly asks for salary.',
            solution:
              'REVOKE SELECT ON employees FROM readonly_role;\nGRANT SELECT (id, name, dept) ON employees TO readonly_role;\n\nSET ROLE readonly_role;\nSELECT * FROM employees;\n-- ERROR: permission denied for table employees\nSELECT id, name, dept FROM employees;   -- works\nSELECT salary FROM employees;\n-- ERROR: permission denied for table employees\nRESET ROLE;',
            explanation:
              'Column grants are enforced per referenced column: SELECT * expands to all columns including salary, so it fails; the explicit column list succeeds. This keeps sensitive columns invisible without duplicating the table or maintaining a view — though for PII like SSNs, pairing this with pgcrypto encryption adds a second layer.',
          },
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'Friday deploy: a migration creates a notifications table, the deploy pipeline reports success, and ten minutes later the app throws "permission denied for table notifications" on every request. Existing tables work fine. What happened?',
            options: [
              'The migration failed silently and the table does not exist',
              'GRANTs only cover objects that existed when they ran — the new table, owned by migration_user, has no grants for app_role; ALTER DEFAULT PRIVILEGES FOR ROLE migration_user would have granted them automatically',
              'The app cached its permission set and needs a restart to pick up the new table',
            ],
            answer: 1,
            explanation:
              'GRANT ... ON ALL TABLES is a snapshot, not a subscription. Every table created after it needs its own grant — unless default privileges for the creating role exist, which apply the grants at CREATE time. This is the single most common Postgres permissions bug in teams running per-role migrations.',
          },
          {
            question:
              'An intern is given a "read-only" login (SELECT-only grants on a Postgres 13 database) — yet during an experiment they manage to create tables and a function in the public schema. How, and what is the fix?',
            options: [
              'The DBA accidentally granted CREATE to the intern — audit and revoke it from the user',
              'SELECT implies CREATE in the same schema on older Postgres versions',
              'Before Postgres 15, PUBLIC (every authenticated role) has CREATE on the public schema by default — fix with REVOKE CREATE ON SCHEMA public FROM PUBLIC',
            ],
            answer: 2,
            explanation:
              'The grants to the intern were fine; the schema default was the hole. Any role could create objects in public — including functions that shadow trusted ones via search_path, a real escalation path. One REVOKE closes it (and Postgres 15+ ships closed). Note the related trap: object OWNERS can also DROP/ALTER regardless of grants, so the app user should never own tables.',
          },
          {
            question:
              "A pentest injects ' OR '1'='1 through a raw SQL endpoint in a multi-tenant app. The always-true condition executed — but the response contained only the test tenant's 12 orders, not the full 2-million-row table. Which control did that?",
            options: [
              "Row-Level Security: the policy filter on tenant_id = current_setting('app.tenant_id') is applied by the database before any user WHERE clause, injected or not",
              'The connection pooler detected the anomalous query and truncated the result',
              "Parameterized queries neutralized the injection so only the tenant's rows matched",
            ],
            answer: 0,
            explanation:
              "The injection genuinely succeeded — parameterization was bypassed (raw SQL), so option 3 is wrong. But RLS operates below the query text: the policy is combined with whatever the query asks for, so even WHERE '1'='1' can only ever see the current tenant's rows. Defense in depth turned a database-wide dump into a 12-row leak.",
          },
          {
            question:
              'Your Django app connects with sslmode=require and the security team still flags the database connection as MITM-able. The connection IS encrypted — what is missing?',
            options: [
              'Nothing — require is the strongest sslmode and the finding is a false positive',
              'require encrypts but accepts ANY certificate, so an attacker can terminate TLS with their own cert and proxy the traffic; only verify-full (trusted CA + hostname match) proves the server is yours',
              'The server needs ssl_min_protocol_version raised to TLS 1.3, which enables certificate checking',
            ],
            answer: 1,
            explanation:
              'Encryption without authentication protects you only from passive listeners. With require, a machine-in-the-middle presents its own certificate, your client happily accepts it, and the attacker reads everything in plaintext while re-encrypting to the real server. verify-ca checks the CA signature; verify-full additionally matches the hostname — the only level that stops a stolen-but-valid cert for a different host.',
          },
          {
            question:
              'A DATABASE_URL with valid credentials for your production database is found in a public GitHub repo. Team A ran their app as the postgres superuser; Team B ran theirs as app_user (member of a CRUD-only app_role, not table owner). Both rotate the password within an hour. Who might still be breached?',
            options: [
              'Neither — rotating the password ends the incident in both cases',
              'Team B — restricted roles are easier to enumerate and attack',
              "Team A — a superuser session could have created persistent backdoors (e.g., a SECURITY DEFINER function owned by a privileged role, or a new login role), which survive the password rotation; Team B's attacker could only read/write a few tables and leave nothing persistent",
            ],
            answer: 2,
            explanation:
              "Superuser bypasses every check, so an hour of access is an hour of arbitrary changes: new roles, backdoor functions that execute with their owner's privileges, altered pg_hba rules. Rotation fixes the credential, not the changes made with it — Team A needs a full audit. Least privilege is exactly about making the leaked credential boring: Team B's blast radius was bounded CRUD.",
          },
          {
            question:
              "You enable RLS on the invoices table with a tenant policy and everything works — except a nightly maintenance script, which connects as the table owner and still sees every tenant's invoices. Why?",
            options: [
              'Table owners (and superusers) bypass RLS policies unless you run ALTER TABLE invoices FORCE ROW LEVEL SECURITY',
              'RLS policies expire at the end of each session and the nightly script starts a fresh one',
              'The script uses a WHERE clause, which overrides RLS policies',
            ],
            answer: 0,
            explanation:
              'ENABLE ROW LEVEL SECURITY applies policies to other roles, but the owner is exempt by default — convenient for admin, dangerous if the app connects as the owner (another reason it never should). FORCE extends enforcement to the owner too. User WHERE clauses never override policies; they are ANDed with them.',
          },
          {
            question:
              'In pg_hba.conf, an engineer adds "host all all 10.0.0.0/8 scram-sha-256" ABOVE the existing "hostssl mydb app_user 10.0.1.0/24 scram-sha-256" line. What changed for the app servers?',
            options: [
              'Nothing — both lines allow the app with scram, so the order is cosmetic',
              'The app can now connect WITHOUT TLS: matching is top-down and first-match-wins, and the new broader host line (which does not require SSL) matches app connections before the hostssl line is ever reached',
              'The app is locked out because two lines now conflict',
            ],
            answer: 1,
            explanation:
              'pg_hba.conf stops at the first line whose TYPE/DATABASE/USER/ADDRESS all match — later lines are never consulted. 10.0.1.0/24 is inside 10.0.0.0/8, so the new host line captures the app\'s connections and, being "host" rather than "hostssl", accepts plaintext connections. Ordering is part of the security model: specific and strict lines go above broad ones, deny-all goes last.',
          },
          {
            question:
              'Compliance asks: "show us every user who read the payments table in March, including ad-hoc SELECTs from the analytics team." Your Postgres has default logging (log_connections=on, slow-query logging). Can you answer?',
            options: [
              'Yes — pg_stat_activity retains per-user query history for twelve months',
              'Yes — log_connections records which tables each session touched',
              "No — default logging captures connections and slow queries, not who-read-what; you need pgaudit with log classes (e.g. pgaudit.log = 'read, write, ddl, role'), ideally scoped to sensitive tables via an audit role",
            ],
            answer: 2,
            explanation:
              'pg_stat_activity is a live snapshot, not history, and connection logs say who connected, not what they read. pgaudit adds the statement-level trail (READ/WRITE/DDL/ROLE classes) that PCI-DSS and HIPAA audits expect. Enable it before the incident — audit logs cannot be produced retroactively.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
