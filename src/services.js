// Databases, as install lines and start lines. Shared by the rescue and by the untouched control, so the comparison is fair.
// Every one listens on this machine only, accepts any user name and password, and starts empty.
export const MONGO = ['2.6.12', '3.6.23', '4.0.28', '7.0.24'];
export const POSTGRES = ['9.6.24', '13.23.0', '16.16.0'];
// Oracle's own small packages. Plain "mysql" is today's MariaDB, which refuses some schemas that MySQL accepted.
export const MYSQL = { '5.6.51': '5.6.51-1debian9', '5.7.42': '5.7.42-1debian10' };
export const SERVICES = ['redis', 'mysql', ...Object.keys(MYSQL).map((v) => `mysql@${v}`), ...MONGO.map((v) => `mongodb@${v}`), ...POSTGRES.map((v) => `postgres@${v}`)];
export const eraOf = (list, date, cuts) => list[cuts.filter((c) => date >= c).length] || list.at(-1);
export const mongoFor = (date) => eraOf(MONGO, date, ['2016-06-01', '2019-01-01', '2022-06-01']);
export const postgresFor = (date) => eraOf(POSTGRES, date, ['2019-10-01', '2023-09-01']);
export const mysqlFor = (date) => (date < '2018-01-01' ? 'mysql@5.6.51' : date < '2021-06-01' ? 'mysql@5.7.42' : 'mysql');

