import type { ConnectionProfile } from '../types/schema';

export function buildConnectionUri(profile: ConnectionProfile, maskPassword = true): string {
  const user = encodeURIComponent(profile.username || '');
  const pass = profile.password
    ? maskPassword
      ? '********'
      : encodeURIComponent(profile.password)
    : '';
  const auth = user ? (pass ? `${user}:${pass}@` : `${user}@`) : '';
  const host = profile.host || 'localhost';
  const db = profile.database || '';

  switch (profile.engine) {
    case 'sqlite':
      return `sqlite:///${db || './database.db'}`;
    case 'postgres':
      return `postgresql://${auth}${host}:${profile.port || 5432}/${db}${profile.ssl ? '?sslmode=require' : ''}`;
    case 'mysql':
      return `mysql://${auth}${host}:${profile.port || 3306}/${db}${profile.ssl ? '?ssl=true' : ''}`;
    case 'mariadb':
      return `mariadb://${auth}${host}:${profile.port || 3306}/${db}${profile.ssl ? '?ssl=true' : ''}`;
    case 'mssql':
      return `sqlserver://${host}:${profile.port || 1433};database=${db};user=${profile.username};password=${pass};encrypt=${profile.ssl}`;
    case 'oracle':
      return `oracle://${auth}${host}:${profile.port || 1521}/${db}`;
    case 'mongodb':
      return `mongodb://${auth}${host}:${profile.port || 27017}/${db}${profile.ssl ? '?tls=true' : ''}`;
    case 'redis':
      return `${profile.ssl ? 'rediss' : 'redis'}://${auth}${host}:${profile.port || 6379}/${db || '0'}`;
  }
}

export function validateConnectionProfile(profile: ConnectionProfile): string[] {
  const errors: string[] = [];
  if (!profile.name.trim()) errors.push('Profile name is required.');
  if (profile.engine === 'sqlite') {
    if (!profile.database.trim()) errors.push('Database file path is required for SQLite.');
  } else {
    if (!profile.host.trim()) errors.push('Host is required.');
    if (!profile.port || profile.port < 1 || profile.port > 65535) {
      errors.push('Port must be between 1 and 65535.');
    }
    if (!profile.database.trim()) errors.push('Database name/index is required.');
  }
  if (profile.sshTunnel && !profile.sshHost?.trim()) {
    errors.push('SSH host is required when SSH tunnel is enabled.');
  }
  return errors;
}
