// Databases, as install lines and start lines. Shared by the rescue and by the untouched control, so the comparison is fair.
// Every one listens on this machine only, accepts any user name and password, and starts empty.
export const MONGO = ['2.6.12', '3.6.23', '4.0.28', '7.0.24'];
export const POSTGRES = ['9.6.24', '13.23.0', '16.16.0'];
// Oracle's own small packages. Plain "mysql" is today's MariaDB, which refuses some schemas that MySQL accepted.
export const MYSQL = { '5.6.51': '5.6.51-1debian9', '5.7.42': '5.7.42-1debian10' };
export const SERVICES = [
  'redis',
  'mysql',
  ...Object.keys(MYSQL).map((v) => `mysql@${v}`),
  ...MONGO.map((v) => `mongodb@${v}`),
  ...POSTGRES.map((v) => `postgres@${v}`),
];
export const eraOf = (list, date, cuts) => list[cuts.filter((c) => date >= c).length] || list.at(-1);
export const mongoFor = (date) => eraOf(MONGO, date, ['2016-06-01', '2019-01-01', '2022-06-01']);
export const postgresFor = (date) => eraOf(POSTGRES, date, ['2019-10-01', '2023-09-01']);
export const mysqlFor = (date) => (date < '2018-01-01' ? 'mysql@5.6.51' : date < '2021-06-01' ? 'mysql@5.7.42' : 'mysql');

const wait = (port) => `for i in $(seq 1 120); do (exec 3<>/dev/tcp/127.0.0.1/${port}) 2>/dev/null && break; sleep 0.25; done`;
const apt = (cmd, pkgs) =>
  `command -v ${cmd} >/dev/null || { sudo apt-get update -qq && sudo env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends ${pkgs} >/dev/null 2>&1; }`;

export function serviceLines(services, { databases = [], users = [] } = {}) {
  const pick = (n) => services.find((s) => s.startsWith(n + '@'))?.split('@')[1],
    mongo = pick('mongodb'),
    pg = pick('postgres');
  const install = [],
    run = [],
    names = [...new Set(databases)];
  if (mongo) {
    const build = mongo >= '5' ? `ubuntu2204-${mongo}` : mongo,
      dir = `mongodb-linux-x86_64-${build}`;
    install.push(
      `echo "-- service: mongodb ${mongo}"`,
      `curl -fsSL https://fastdl.mongodb.org/linux/${dir}.tgz | tar xz -C "$ROOT"`,
      'mkdir -p "$ROOT/db"',
    );
    run.push(
      `pgrep -x mongod >/dev/null || (setsid nohup "$ROOT/${dir}/bin/mongod" --dbpath "$ROOT/db" --bind_ip 127.0.0.1${mongo.startsWith('2') ? ' --smallfiles --nojournal' : ''} > "$ROOT/mongo.log" 2>&1 < /dev/null &)`,
      wait(27017),
    );
  }
  if (services.includes('redis')) {
    install.push('echo "-- service: redis"', apt('redis-server', 'redis-server'));
    run.push(
      'pgrep -x redis-server >/dev/null || (setsid nohup redis-server --save "" > "$ROOT/redis.log" 2>&1 < /dev/null &)',
      wait(6379),
    );
  }
  if (pg) {
    const jar = `https://repo1.maven.org/maven2/io/zonky/test/postgres/embedded-postgres-binaries-linux-amd64/${pg}/embedded-postgres-binaries-linux-amd64-${pg}.jar`;
    install.push(
      `echo "-- service: postgresql ${pg}"`,
      apt('psql', 'postgresql-client'),
      'mkdir -p "$ROOT/postgres"',
      `curl -fsSL ${jar} -o "$ROOT/postgres.jar"`,
      '(cd "$ROOT/postgres" && unzip -qp ../postgres.jar "*.txz" | tar xJ)',
      '"$ROOT/postgres/bin/initdb" -D "$ROOT/pgdata" -U postgres -A trust -E UTF8 --locale=C >/dev/null',
    );
    run.push(
      'pgrep -x postgres >/dev/null || (setsid nohup "$ROOT/postgres/bin/postgres" -D "$ROOT/pgdata" -c listen_addresses=localhost -k /tmp > "$ROOT/postgres.log" 2>&1 < /dev/null &)',
      wait(5432),
      'for i in $(seq 1 40); do psql -h 127.0.0.1 -U postgres -c "select 1" >/dev/null 2>&1 && break; sleep 0.25; done',
      ...[...new Set([...users, '$(id -un)'])]
        .filter((u) => u !== 'postgres')
        .map((u) => `psql -qh 127.0.0.1 -U postgres -c "create role \\"${u}\\" superuser login" 2>/dev/null || true`),
      ...names.map((d) => `psql -qh 127.0.0.1 -U postgres -c "create database \\"${d}\\"" 2>/dev/null || true`),
    );
  }
  const my = pick('mysql'),
    made = names.map((d) => `mariadb -h 127.0.0.1 -e 'create database if not exists \`${d}\`' || true`);
  // Today's command-line client insists on encryption, which a local server of that age does not offer.
  const client = 'printf \'[client]\\nhost=127.0.0.1\\nskip-ssl\\n\' > "$HOME/.my.cnf"';
  if (my) {
    install.push(
      `echo "-- service: mysql ${my}"`,
      apt(
        'mariadb',
        'mariadb-client mariadb-client-compat libnuma1 "$(apt-cache show libaio1t64 >/dev/null 2>&1 && echo libaio1t64 || echo libaio1)"',
      ),
      client,
      `curl -fsSL https://repo.mysql.com/apt/debian/pool/mysql-${my.slice(0, 3)}/m/mysql-community/mysql-community-server_${MYSQL[my]}_amd64.deb -o "$ROOT/mysql.deb"`,
      'dpkg-deb -x "$ROOT/mysql.deb" "$ROOT/mysql-server"; mkdir -p "$ROOT/mysql" "$ROOT/mysql-server/lib"',
      'ln -sf "$(ls /usr/lib/x86_64-linux-gnu/libaio.so.1* | head -1)" "$ROOT/mysql-server/lib/libaio.so.1"; export LD_LIBRARY_PATH="$ROOT/mysql-server/lib"',
      my < '5.7'
        ? '(echo "create database mysql;"; echo "use mysql;"; cat "$ROOT/mysql-server/usr/share/mysql/mysql_system_tables.sql") | "$ROOT/mysql-server/usr/sbin/mysqld" --no-defaults --bootstrap --basedir="$ROOT/mysql-server/usr" --datadir="$ROOT/mysql" --lower-case-table-names=1 >/dev/null 2>&1'
        : '"$ROOT/mysql-server/usr/sbin/mysqld" --no-defaults --initialize-insecure --basedir="$ROOT/mysql-server/usr" --datadir="$ROOT/mysql" --lower-case-table-names=1 >/dev/null 2>&1',
      'unset LD_LIBRARY_PATH',
    );
    run.push(
      `pgrep -x mysqld >/dev/null || (LD_LIBRARY_PATH="$ROOT/mysql-server/lib" setsid nohup "$ROOT/mysql-server/usr/sbin/mysqld" --no-defaults --basedir="$ROOT/mysql-server/usr" --datadir="$ROOT/mysql" --socket=/tmp/mysql.sock --bind-address=127.0.0.1 --port=3306 --skip-grant-tables --sql-mode= --lower-case-table-names=1 --innodb-large-prefix=1 --innodb-file-format=Barracuda --secure-file-priv= > "$ROOT/mysql.log" 2>&1 < /dev/null &)`,
      wait(3306),
      ...made,
    );
  } else if (services.includes('mysql')) {
    install.push(
      'echo "-- service: mysql (mariadb)"',
      apt('mariadbd', 'mariadb-server mariadb-client mariadb-client-compat'),
      '# the package starts a server of its own, with other settings',
      'sudo pkill -x mariadbd || true; for i in $(seq 1 40); do pgrep -x mariadbd >/dev/null || break; sleep 0.25; done',
      client,
      'mariadb-install-db --no-defaults --datadir="$ROOT/mysql" --lower-case-table-names=1 --skip-test-db >/dev/null 2>&1',
    );
    // No grant tables: whatever user and password the project was written with will be accepted.
    run.push(
      'pgrep -x mariadbd >/dev/null || (setsid nohup "$(command -v mariadbd || echo /usr/sbin/mariadbd)" --no-defaults --datadir="$ROOT/mysql" --socket=/tmp/mysql.sock --bind-address=127.0.0.1 --port=3306 --skip-grant-tables --sql-mode= --lower-case-table-names=1 > "$ROOT/mysql.log" 2>&1 < /dev/null &)',
      wait(3306),
      ...made,
    );
  }
  return { install, run };
}

/** The project's own table definitions, loaded into the database its settings name. Only when it is clear which file and which database. */
export function schemaFix(s, services, databases, root = '.') {
  const f = s.schema,
    engine = services.some((x) => x.startsWith('mysql'))
      ? 'mysql'
      : services.some((x) => x.startsWith('postgres'))
        ? 'postgres'
        : null;
  if (!f || !engine || !/^[\w./ -]+$/.test(f.file) || (f.mysql && engine === 'postgres') || (databases.length !== 1 && !f.own))
    return [];
  const file = `'${root === '.' ? f.file : f.file.startsWith(root + '/') ? f.file.slice(root.length + 1) : '../'.repeat(root.split('/').length) + f.file}'`,
    db = databases.length === 1 ? ` ${databases[0]}` : '';
  return [
    {
      why: `Its tables are described in ${f.file.split('/').pop()}, so that is loaded first`,
      sh: engine === 'mysql' ? `mariadb -h 127.0.0.1${db} < ${file}` : `psql -q -v ON_ERROR_STOP=1${db} -f ${file}`,
      setup: true,
    },
  ];
}
