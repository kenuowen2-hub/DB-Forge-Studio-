import type {
  AbstractDataType,
  CanonicalSchema,
  ConnectionProfile,
  SchemaColumn,
  SqlDialect,
} from '../types/schema';

function toPascalCase(str: string): string {
  return str
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : ''))
    .join('');
}

function toCamelCase(str: string): string {
  const p = toPascalCase(str);
  return p ? p[0].toLowerCase() + p.slice(1) : '';
}

function singularize(name: string): string {
  if (name.endsWith('ies') && name.length > 3) return name.slice(0, -3) + 'y';
  if (name.endsWith('ses') && name.length > 3) return name.slice(0, -2);
  if (name.endsWith('s') && !name.endsWith('ss') && name.length > 2) return name.slice(0, -1);
  return name;
}

function prismaType(type: AbstractDataType): string {
  switch (type) {
    case 'INT':
      return 'Int';
    case 'BIGINT':
      return 'BigInt';
    case 'DECIMAL':
      return 'Decimal';
    case 'VARCHAR':
    case 'TEXT':
    case 'UUID':
      return 'String';
    case 'BOOLEAN':
      return 'Boolean';
    case 'DATE':
    case 'DATETIME':
    case 'TIMESTAMP':
      return 'DateTime';
    case 'JSON':
      return 'Json';
    case 'BLOB':
      return 'Bytes';
  }
}

export function compilePrisma(schema: CanonicalSchema, dialect: SqlDialect): string {
  const provider =
    dialect === 'mysql' || dialect === 'mariadb'
      ? 'mysql'
      : dialect === 'sqlite'
        ? 'sqlite'
        : dialect === 'mssql'
          ? 'sqlserver'
          : 'postgresql';

  const parts: string[] = [
    `generator client {\n  provider = "prisma-client-js"\n}\n\ndatasource db {\n  provider = "${provider}"\n  url      = env("DATABASE_URL")\n}`,
  ];

  for (const en of schema.enums) {
    parts.push(`enum ${toPascalCase(en.name)} {\n${en.values.map((v) => `  ${v}`).join('\n')}\n}`);
  }

  const tableById = new Map(schema.tables.map((t) => [t.id, t]));

  for (const table of schema.tables) {
    const modelName = toPascalCase(singularize(table.name));
    const lines: string[] = [];

    for (const col of table.columns) {
      const baseType =
        col.enumName && schema.enums.some((e) => e.name === col.enumName)
          ? toPascalCase(col.enumName)
          : prismaType(col.type);
      const opt = col.notNull || col.primaryKey ? '' : '?';
      const attrs: string[] = [];

      if (col.primaryKey) attrs.push('@id');
      if (col.autoIncrement) attrs.push('@default(autoincrement())');
      else if (col.type === 'UUID' && col.primaryKey) attrs.push('@default(uuid())');
      else if (col.defaultValue) {
        const up = col.defaultValue.toUpperCase();
        if (up === 'CURRENT_TIMESTAMP' || up === 'NOW()') attrs.push('@default(now())');
        else if (col.type === 'BOOLEAN') {
          attrs.push(`@default(${up === 'TRUE' || col.defaultValue === '1' ? 'true' : 'false'})`);
        } else {
          attrs.push(`@default(${col.defaultValue.replace(/'/g, '"')})`);
        }
      }
      if (col.unique && !col.primaryKey) attrs.push('@unique');
      if (col.type === 'VARCHAR' && col.length && provider === 'postgresql') {
        attrs.push(`@db.VarChar(${col.length})`);
      }
      if (col.type === 'DECIMAL' && col.length && provider !== 'sqlite') {
        attrs.push(`@db.Decimal(${col.length})`);
      }

      const field = toCamelCase(col.name);
      if (field !== col.name) attrs.push(`@map("${col.name}")`);

      lines.push(`  ${field.padEnd(18)} ${(baseType + opt).padEnd(14)} ${attrs.join(' ')}`.trimEnd());
    }

    // Outgoing FK relations
    for (const fk of schema.foreignKeys.filter((f) => f.sourceTableId === table.id)) {
      const tgt = tableById.get(fk.targetTableId);
      if (!tgt) continue;
      const tgtModel = toPascalCase(singularize(tgt.name));
      const relName = toCamelCase(fk.sourceColumn.replace(/_id$/, '')) || toCamelCase(singularize(tgt.name));
      const srcCol = table.columns.find((c) => c.name === fk.sourceColumn);
      const opt = srcCol?.notNull ? '' : '?';
      lines.push(
        `  ${relName.padEnd(18)} ${(tgtModel + opt).padEnd(14)} @relation(fields: [${toCamelCase(fk.sourceColumn)}], references: [${toCamelCase(fk.targetColumn)}], onDelete: ${fk.onDelete === 'SET NULL' ? 'SetNull' : fk.onDelete === 'NO ACTION' ? 'NoAction' : toPascalCase(fk.onDelete)})`
      );
    }

    // Incoming FK relations
    for (const fk of schema.foreignKeys.filter((f) => f.targetTableId === table.id)) {
      const src = tableById.get(fk.sourceTableId);
      if (!src) continue;
      const srcModel = toPascalCase(singularize(src.name));
      const relField = toCamelCase(src.name);
      lines.push(`  ${relField.padEnd(18)} ${srcModel}[]`);
    }

    for (const idx of table.indexes) {
      if (idx.columns.length > 0) {
        lines.push(`  @@index([${idx.columns.map(toCamelCase).join(', ')}], name: "${idx.name}")`);
      }
    }
    for (const uq of table.uniqueConstraints) {
      if (uq.columns.length > 0) {
        lines.push(`  @@unique([${uq.columns.map(toCamelCase).join(', ')}])`);
      }
    }
    lines.push(`  @@map("${table.name}")`);

    parts.push(`model ${modelName} {\n${lines.join('\n')}\n}`);
  }

  return parts.join('\n\n');
}

export function compileDrizzle(schema: CanonicalSchema, dialect: SqlDialect): string {
  const isMysql = dialect === 'mysql' || dialect === 'mariadb';
  const isSqlite = dialect === 'sqlite';
  const corePkg = isMysql
    ? 'drizzle-orm/mysql-core'
    : isSqlite
      ? 'drizzle-orm/sqlite-core'
      : 'drizzle-orm/pg-core';
  const tblFn = isMysql ? 'mysqlTable' : isSqlite ? 'sqliteTable' : 'pgTable';

  const imports = new Set<string>([tblFn, 'index']);
  const tableById = new Map(schema.tables.map((t) => [t.id, t]));

  const colExpr = (col: SchemaColumn): string => {
    let fn = 'text';
    let call = '';
    if (isSqlite) {
      if (col.type === 'INT' || col.type === 'BIGINT' || col.type === 'BOOLEAN') {
        fn = 'integer';
        call = `integer('${col.name}'${col.type === 'BOOLEAN' ? ", { mode: 'boolean' }" : ''})`;
      } else if (col.type === 'DECIMAL') {
        fn = 'real';
        call = `real('${col.name}')`;
      } else {
        fn = 'text';
        call = `text('${col.name}')`;
      }
    } else if (isMysql) {
      switch (col.type) {
        case 'INT':
          fn = 'int';
          call = `int('${col.name}')`;
          break;
        case 'BIGINT':
          fn = 'bigint';
          call = `bigint('${col.name}', { mode: 'number' })`;
          break;
        case 'DECIMAL': {
          const [p, s] = (col.length || '12,2').split(',').map((x) => x.trim());
          fn = 'decimal';
          call = `decimal('${col.name}', { precision: ${p || 12}, scale: ${s || 2} })`;
          break;
        }
        case 'VARCHAR':
          fn = 'varchar';
          call = `varchar('${col.name}', { length: ${col.length || 255} })`;
          break;
        case 'BOOLEAN':
          fn = 'boolean';
          call = `boolean('${col.name}')`;
          break;
        case 'DATETIME':
          fn = 'datetime';
          call = `datetime('${col.name}')`;
          break;
        case 'TIMESTAMP':
          fn = 'timestamp';
          call = `timestamp('${col.name}')`;
          break;
        case 'JSON':
          fn = 'json';
          call = `json('${col.name}')`;
          break;
        default:
          fn = 'text';
          call = `text('${col.name}')`;
      }
    } else {
      switch (col.type) {
        case 'INT':
          fn = col.autoIncrement ? 'serial' : 'integer';
          call = `${fn}('${col.name}')`;
          break;
        case 'BIGINT':
          fn = col.autoIncrement ? 'bigserial' : 'bigint';
          call =
            col.autoIncrement
              ? `bigserial('${col.name}', { mode: 'number' })`
              : `bigint('${col.name}', { mode: 'number' })`;
          break;
        case 'DECIMAL': {
          const [p, s] = (col.length || '12,2').split(',').map((x) => x.trim());
          fn = 'numeric';
          call = `numeric('${col.name}', { precision: ${p || 12}, scale: ${s || 2} })`;
          break;
        }
        case 'VARCHAR':
          fn = 'varchar';
          call = `varchar('${col.name}', { length: ${col.length || 255} })`;
          break;
        case 'BOOLEAN':
          fn = 'boolean';
          call = `boolean('${col.name}')`;
          break;
        case 'DATE':
          fn = 'date';
          call = `date('${col.name}')`;
          break;
        case 'DATETIME':
        case 'TIMESTAMP':
          fn = 'timestamp';
          call = `timestamp('${col.name}'${col.type === 'TIMESTAMP' ? ', { withTimezone: true }' : ''})`;
          break;
        case 'UUID':
          fn = 'uuid';
          call = `uuid('${col.name}')`;
          break;
        case 'JSON':
          fn = 'jsonb';
          call = `jsonb('${col.name}')`;
          break;
        default:
          fn = 'text';
          call = `text('${col.name}')`;
      }
    }
    imports.add(fn);

    let chain = call;
    if (col.primaryKey) {
      chain += col.autoIncrement && isMysql ? '.primaryKey().autoincrement()' : '.primaryKey()';
    }
    if (col.notNull && !col.primaryKey) chain += '.notNull()';
    if (col.unique && !col.primaryKey) chain += '.unique()';
    if (col.defaultValue) {
      const up = col.defaultValue.toUpperCase();
      if (up === 'CURRENT_TIMESTAMP' || up === 'NOW()') chain += '.defaultNow()';
      else chain += `.default(${col.defaultValue})`;
    }
    return chain;
  };

  const blocks: string[] = [];
  for (const table of schema.tables) {
    const varName = toCamelCase(table.name);
    const cols = table.columns.map((c) => {
      let expr = colExpr(c);
      const fk = schema.foreignKeys.find(
        (f) => f.sourceTableId === table.id && f.sourceColumn === c.name
      );
      if (fk) {
        const tgt = tableById.get(fk.targetTableId);
        if (tgt) {
          expr += `.references(() => ${toCamelCase(tgt.name)}.${toCamelCase(fk.targetColumn)}, { onDelete: '${fk.onDelete.toLowerCase()}' })`;
        }
      }
      return `  ${toCamelCase(c.name)}: ${expr},`;
    });

    const idxLines = table.indexes.map(
      (idx) =>
        `  ${toCamelCase(idx.name)}: index('${idx.name}').on(${idx.columns.map((c) => `table.${toCamelCase(c)}`).join(', ')}),`
    );

    const extra = idxLines.length > 0 ? `, (table) => ({\n${idxLines.join('\n')}\n})` : '';
    blocks.push(`export const ${varName} = ${tblFn}('${table.name}', {\n${cols.join('\n')}\n}${extra});`);
  }

  return `import {\n  ${Array.from(imports).sort().join(',\n  ')},\n} from '${corePkg}';\n\n${blocks.join('\n\n')}`;
}

function tsType(type: AbstractDataType): string {
  switch (type) {
    case 'INT':
    case 'BIGINT':
    case 'DECIMAL':
      return 'number';
    case 'BOOLEAN':
      return 'boolean';
    case 'DATE':
    case 'DATETIME':
    case 'TIMESTAMP':
      return 'Date';
    case 'JSON':
      return 'Record<string, unknown>';
    case 'BLOB':
      return 'Buffer';
    default:
      return 'string';
  }
}

export function compileTypeORM(schema: CanonicalSchema): string {
  const blocks: string[] = [
    `import {\n  Entity,\n  PrimaryGeneratedColumn,\n  PrimaryColumn,\n  Column,\n  Index,\n  ManyToOne,\n  JoinColumn,\n} from 'typeorm';`,
  ];
  const tableById = new Map(schema.tables.map((t) => [t.id, t]));

  for (const table of schema.tables) {
    const cls = toPascalCase(singularize(table.name));
    const lines: string[] = [];

    for (const col of table.columns) {
      const prop = toCamelCase(col.name);
      const tType = tsType(col.type);
      const nullable = !col.notNull && !col.primaryKey;
      const opt = nullable ? '?' : '!';
      if (col.primaryKey && col.autoIncrement) {
        lines.push(`  @PrimaryGeneratedColumn('${col.type === 'BIGINT' ? 'increment' : 'increment'}')`);
      } else if (col.primaryKey) {
        lines.push(
          `  @PrimaryColumn({ name: '${col.name}'${col.type === 'UUID' ? ", type: 'uuid'" : ''} })`
        );
      } else {
        const opts: string[] = [`name: '${col.name}'`];
        if (col.type === 'VARCHAR' && col.length) opts.push(`length: ${col.length}`);
        if (col.type === 'TEXT') opts.push(`type: 'text'`);
        if (col.type === 'JSON') opts.push(`type: 'json'`);
        if (col.type === 'DECIMAL' && col.length) {
          const [p, s] = col.length.split(',');
          opts.push(`type: 'decimal', precision: ${p.trim()}, scale: ${(s || '2').trim()}`);
        }
        if (col.unique) opts.push('unique: true');
        if (nullable) opts.push('nullable: true');
        lines.push(`  @Column({ ${opts.join(', ')} })`);
      }
      lines.push(`  ${prop}${opt}: ${tType}${nullable ? ' | null' : ''};\n`);
    }

    for (const fk of schema.foreignKeys.filter((f) => f.sourceTableId === table.id)) {
      const tgt = tableById.get(fk.targetTableId);
      if (!tgt) continue;
      const tgtCls = toPascalCase(singularize(tgt.name));
      const prop = toCamelCase(fk.sourceColumn.replace(/_id$/, '')) || toCamelCase(singularize(tgt.name));
      lines.push(`  @ManyToOne(() => ${tgtCls}, { onDelete: '${fk.onDelete}' })`);
      lines.push(`  @JoinColumn({ name: '${fk.sourceColumn}' })`);
      lines.push(`  ${prop}?: ${tgtCls};\n`);
    }

    const idxDecs = table.indexes.map(
      (idx) => `  @Index('${idx.name}', [${idx.columns.map((c) => `'${toCamelCase(c)}'`).join(', ')}])`
    );
    blocks.push(
      `@Entity('${table.name}')\n${idxDecs.length ? idxDecs.join('\n') + '\n' : ''}export class ${cls} {\n${lines.join('\n').trimEnd()}\n}`
    );
  }

  return blocks.join('\n\n');
}

export function compileSequelize(schema: CanonicalSchema): string {
  const blocks: string[] = [
    `import { DataTypes, Model, Sequelize } from 'sequelize';\n\nexport function initModels(sequelize: Sequelize) {`,
  ];

  const seqType = (col: SchemaColumn): string => {
    switch (col.type) {
      case 'INT':
        return 'DataTypes.INTEGER';
      case 'BIGINT':
        return 'DataTypes.BIGINT';
      case 'DECIMAL':
        return `DataTypes.DECIMAL(${col.length || '12, 2'})`;
      case 'VARCHAR':
        return `DataTypes.STRING(${col.length || 255})`;
      case 'TEXT':
        return 'DataTypes.TEXT';
      case 'BOOLEAN':
        return 'DataTypes.BOOLEAN';
      case 'DATE':
        return 'DataTypes.DATEONLY';
      case 'DATETIME':
      case 'TIMESTAMP':
        return 'DataTypes.DATE';
      case 'UUID':
        return 'DataTypes.UUID';
      case 'JSON':
        return 'DataTypes.JSON';
      case 'BLOB':
        return 'DataTypes.BLOB';
    }
  };

  for (const table of schema.tables) {
    const cls = toPascalCase(singularize(table.name));
    const fields = table.columns.map((c) => {
      const props = [`type: ${seqType(c)}`];
      if (c.primaryKey) props.push('primaryKey: true');
      if (c.autoIncrement) props.push('autoIncrement: true');
      props.push(`allowNull: ${!c.notNull && !c.primaryKey}`);
      if (c.unique && !c.primaryKey) props.push('unique: true');
      if (c.defaultValue) props.push(`defaultValue: ${c.defaultValue}`);
      return `      ${c.name}: { ${props.join(', ')} },`;
    });

    blocks.push(
      `  class ${cls} extends Model {}\n  ${cls}.init(\n    {\n${fields.join('\n')}\n    },\n    {\n      sequelize,\n      tableName: '${table.name}',\n      timestamps: false,\n    }\n  );`
    );
  }

  const returned = schema.tables.map((t) => toPascalCase(singularize(t.name))).join(', ');
  blocks.push(`  return { ${returned} };\n}`);
  return blocks.join('\n\n');
}

export function compileSQLAlchemy(schema: CanonicalSchema): string {
  const parts: string[] = [
    `from sqlalchemy import (\n    BigInteger, Boolean, Column, Date, DateTime, ForeignKey, Index,\n    Integer, JSON, LargeBinary, Numeric, String, Text, func,\n)\nfrom sqlalchemy.orm import DeclarativeBase\n\nclass Base(DeclarativeBase):\n    pass`,
  ];
  const tableById = new Map(schema.tables.map((t) => [t.id, t]));

  const saType = (col: SchemaColumn): string => {
    switch (col.type) {
      case 'INT':
        return 'Integer';
      case 'BIGINT':
        return 'BigInteger';
      case 'DECIMAL':
        return `Numeric(${col.length || '12, 2'})`;
      case 'VARCHAR':
        return `String(${col.length || 255})`;
      case 'TEXT':
        return 'Text';
      case 'BOOLEAN':
        return 'Boolean';
      case 'DATE':
        return 'Date';
      case 'DATETIME':
      case 'TIMESTAMP':
        return 'DateTime(timezone=True)';
      case 'UUID':
        return 'String(36)';
      case 'JSON':
        return 'JSON';
      case 'BLOB':
        return 'LargeBinary';
    }
  };

  for (const table of schema.tables) {
    const cls = toPascalCase(singularize(table.name));
    const lines = [`    __tablename__ = "${table.name}"`];
    if (table.indexes.length > 0) {
      lines.push(
        `    __table_args__ = (\n${table.indexes
          .map((idx) => `        Index("${idx.name}", ${idx.columns.map((c) => `"${c}"`).join(', ')}),`)
          .join('\n')}\n    )`
      );
    }

    for (const col of table.columns) {
      const args = [saType(col)];
      const fk = schema.foreignKeys.find(
        (f) => f.sourceTableId === table.id && f.sourceColumn === col.name
      );
      if (fk) {
        const tgt = tableById.get(fk.targetTableId);
        if (tgt) {
          args.push(`ForeignKey("${tgt.name}.${fk.targetColumn}", ondelete="${fk.onDelete}")`);
        }
      }
      if (col.primaryKey) args.push('primary_key=True');
      if (col.autoIncrement) args.push('autoincrement=True');
      args.push(`nullable=${col.notNull || col.primaryKey ? 'False' : 'True'}`);
      if (col.unique && !col.primaryKey) args.push('unique=True');
      if (col.defaultValue?.toUpperCase() === 'CURRENT_TIMESTAMP') {
        args.push('server_default=func.now()');
      }
      lines.push(`    ${col.name} = Column(${args.join(', ')})`);
    }
    parts.push(`class ${cls}(Base):\n${lines.join('\n')}`);
  }

  return parts.join('\n\n');
}

export function compileDjango(schema: CanonicalSchema): string {
  const parts: string[] = [`from django.db import models`];
  const tableById = new Map(schema.tables.map((t) => [t.id, t]));

  for (const table of schema.tables) {
    const cls = toPascalCase(singularize(table.name));
    const lines: string[] = [];

    for (const col of table.columns) {
      const fk = schema.foreignKeys.find(
        (f) => f.sourceTableId === table.id && f.sourceColumn === col.name
      );
      if (fk) {
        const tgt = tableById.get(fk.targetTableId);
        if (tgt) {
          const onDel =
            fk.onDelete === 'SET NULL'
              ? 'models.SET_NULL'
              : fk.onDelete === 'RESTRICT'
                ? 'models.RESTRICT'
                : 'models.CASCADE';
          const nullOpt = !col.notNull ? ', null=True, blank=True' : '';
          lines.push(
            `    ${col.name.replace(/_id$/, '')} = models.ForeignKey('${toPascalCase(singularize(tgt.name))}', on_delete=${onDel}, db_column='${col.name}'${nullOpt})`
          );
          continue;
        }
      }

      const opts: string[] = [];
      if (col.primaryKey) opts.push('primary_key=True');
      if (col.unique && !col.primaryKey) opts.push('unique=True');
      if (!col.notNull && !col.primaryKey) opts.push('null=True, blank=True');

      let field = '';
      if (col.primaryKey && col.autoIncrement) {
        field = col.type === 'BIGINT' ? 'models.BigAutoField(primary_key=True)' : 'models.AutoField(primary_key=True)';
      } else {
        switch (col.type) {
          case 'INT':
            field = `models.IntegerField(${opts.join(', ')})`;
            break;
          case 'BIGINT':
            field = `models.BigIntegerField(${opts.join(', ')})`;
            break;
          case 'DECIMAL': {
            const [p, s] = (col.length || '12,2').split(',').map((x) => x.trim());
            field = `models.DecimalField(max_digits=${p || 12}, decimal_places=${s || 2}${opts.length ? ', ' + opts.join(', ') : ''})`;
            break;
          }
          case 'VARCHAR':
            field = `models.CharField(max_length=${col.length || 255}${opts.length ? ', ' + opts.join(', ') : ''})`;
            break;
          case 'TEXT':
            field = `models.TextField(${opts.join(', ')})`;
            break;
          case 'BOOLEAN':
            field = `models.BooleanField(${opts.join(', ')})`;
            break;
          case 'DATE':
            field = `models.DateField(${opts.join(', ')})`;
            break;
          case 'DATETIME':
          case 'TIMESTAMP':
            field = `models.DateTimeField(${opts.join(', ')})`;
            break;
          case 'UUID':
            field = `models.UUIDField(${opts.join(', ')})`;
            break;
          case 'JSON':
            field = `models.JSONField(${opts.join(', ')})`;
            break;
          case 'BLOB':
            field = `models.BinaryField(${opts.join(', ')})`;
            break;
        }
      }
      lines.push(`    ${col.name} = ${field}`);
    }

    lines.push(`\n    class Meta:\n        db_table = '${table.name}'`);
    parts.push(`class ${cls}(models.Model):\n${lines.join('\n')}`);
  }

  return parts.join('\n\n');
}

export function compileDBML(schema: CanonicalSchema): string {
  const parts: string[] = [];
  const tableById = new Map(schema.tables.map((t) => [t.id, t]));

  for (const en of schema.enums) {
    parts.push(`Enum ${en.name} {\n${en.values.map((v) => `  ${v}`).join('\n')}\n}`);
  }

  for (const table of schema.tables) {
    const lines: string[] = [];
    for (const col of table.columns) {
      const typeLabel = col.enumName
        ? col.enumName
        : col.length
          ? `${col.type.toLowerCase()}(${col.length})`
          : col.type.toLowerCase();
      const settings: string[] = [];
      if (col.primaryKey) settings.push('pk');
      if (col.autoIncrement) settings.push('increment');
      if (col.notNull && !col.primaryKey) settings.push('not null');
      if (col.unique && !col.primaryKey) settings.push('unique');
      if (col.defaultValue) settings.push(`default: \`${col.defaultValue}\``);
      if (col.comment) settings.push(`note: '${col.comment.replace(/'/g, "\\'")}'`);
      lines.push(`  ${col.name} ${typeLabel}${settings.length ? ` [${settings.join(', ')}]` : ''}`);
    }
    if (table.indexes.length > 0) {
      lines.push('\n  Indexes {');
      for (const idx of table.indexes) {
        const cols = idx.columns.length > 1 ? `(${idx.columns.join(', ')})` : idx.columns[0];
        lines.push(`    ${cols} [name: '${idx.name}'${idx.unique ? ', unique' : ''}]`);
      }
      lines.push('  }');
    }
    if (table.comment) {
      lines.push(`\n  Note: '${table.comment.replace(/'/g, "\\'")}'`);
    }
    parts.push(`Table ${table.name} {\n${lines.join('\n')}\n}`);
  }

  for (const fk of schema.foreignKeys) {
    const src = tableById.get(fk.sourceTableId);
    const tgt = tableById.get(fk.targetTableId);
    if (!src || !tgt) continue;
    const sym = fk.cardinality === '1:1' ? '-' : fk.cardinality === 'N:M' ? '<>' : '>';
    parts.push(
      `Ref ${fk.name}: ${src.name}.${fk.sourceColumn} ${sym} ${tgt.name}.${fk.targetColumn} [delete: ${fk.onDelete.toLowerCase()}, update: ${fk.onUpdate.toLowerCase()}]`
    );
  }

  return parts.join('\n\n');
}

function openApiSchemaForCol(col: SchemaColumn): Record<string, unknown> {
  switch (col.type) {
    case 'INT':
      return { type: 'integer', format: 'int32' };
    case 'BIGINT':
      return { type: 'integer', format: 'int64' };
    case 'DECIMAL':
      return { type: 'number', format: 'double' };
    case 'BOOLEAN':
      return { type: 'boolean' };
    case 'DATE':
      return { type: 'string', format: 'date' };
    case 'DATETIME':
    case 'TIMESTAMP':
      return { type: 'string', format: 'date-time' };
    case 'UUID':
      return { type: 'string', format: 'uuid' };
    case 'JSON':
      return { type: 'object', additionalProperties: true };
    case 'BLOB':
      return { type: 'string', format: 'byte' };
    default:
      return col.length && /^\d+$/.test(col.length)
        ? { type: 'string', maxLength: Number(col.length) }
        : { type: 'string' };
  }
}

export function compileOpenAPI(schema: CanonicalSchema, projectName: string): string {
  const paths: Record<string, unknown> = {};
  const schemas: Record<string, unknown> = {};

  for (const table of schema.tables) {
    const model = toPascalCase(singularize(table.name));
    const props: Record<string, unknown> = {};
    const required: string[] = [];

    for (const col of table.columns) {
      props[col.name] = {
        ...openApiSchemaForCol(col),
        ...(col.comment ? { description: col.comment } : {}),
        ...(col.notNull ? {} : { nullable: true }),
      };
      if (col.notNull && !col.autoIncrement) required.push(col.name);
    }

    schemas[model] = {
      type: 'object',
      ...(table.comment ? { description: table.comment } : {}),
      properties: props,
      ...(required.length ? { required } : {}),
    };

    const collectionPath = `/api/v1/${table.name}`;
    const itemPath = `/api/v1/${table.name}/{id}`;

    paths[collectionPath] = {
      get: {
        tags: [table.name],
        summary: `List ${table.name}`,
        responses: {
          '200': {
            description: 'OK',
            content: {
              'application/json': {
                schema: { type: 'array', items: { $ref: `#/components/schemas/${model}` } },
              },
            },
          },
        },
      },
      post: {
        tags: [table.name],
        summary: `Create ${singularize(table.name)}`,
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: `#/components/schemas/${model}` } },
          },
        },
        responses: {
          '201': {
            description: 'Created',
            content: {
              'application/json': { schema: { $ref: `#/components/schemas/${model}` } },
            },
          },
        },
      },
    };

    paths[itemPath] = {
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      get: {
        tags: [table.name],
        summary: `Get ${singularize(table.name)} by ID`,
        responses: {
          '200': {
            description: 'OK',
            content: {
              'application/json': { schema: { $ref: `#/components/schemas/${model}` } },
            },
          },
        },
      },
      patch: {
        tags: [table.name],
        summary: `Update ${singularize(table.name)}`,
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: `#/components/schemas/${model}` } },
          },
        },
        responses: { '200': { description: 'Updated' } },
      },
      delete: {
        tags: [table.name],
        summary: `Delete ${singularize(table.name)}`,
        responses: { '204': { description: 'Deleted' } },
      },
    };
  }

  return JSON.stringify(
    {
      openapi: '3.0.3',
      info: {
        title: `${projectName} API`,
        version: '1.0.0',
        description: 'Auto-generated REST API specification from DBForge Studio schema.',
      },
      paths,
      components: { schemas },
    },
    null,
    2
  );
}

export function buildDataDictionaryRows(schema: CanonicalSchema) {
  const tableById = new Map(schema.tables.map((t) => [t.id, t]));
  const columnsSheet = schema.tables.flatMap((table) =>
    table.columns.map((col) => {
      const fk = schema.foreignKeys.find(
        (f) => f.sourceTableId === table.id && f.sourceColumn === col.name
      );
      const tgt = fk ? tableById.get(fk.targetTableId) : undefined;
      return {
        Table: table.name,
        Column: col.name,
        'Data Type': col.length ? `${col.type}(${col.length})` : col.type,
        'Primary Key': col.primaryKey ? 'YES' : 'NO',
        'Auto Increment': col.autoIncrement ? 'YES' : 'NO',
        'Not Null': col.notNull ? 'YES' : 'NO',
        Unique: col.unique ? 'YES' : 'NO',
        Default: col.defaultValue || '',
        'Foreign Key Ref': fk && tgt ? `${tgt.name}.${fk.targetColumn}` : '',
        Check: col.checkConstraint || '',
        Comment: col.comment || '',
      };
    })
  );

  const relationshipsSheet = schema.foreignKeys.map((fk) => {
    const src = tableById.get(fk.sourceTableId);
    const tgt = tableById.get(fk.targetTableId);
    return {
      Constraint: fk.name,
      'Source Table': src?.name || '',
      'Source Column': fk.sourceColumn,
      'Target Table': tgt?.name || '',
      'Target Column': fk.targetColumn,
      Cardinality: fk.cardinality,
      'On Delete': fk.onDelete,
      'On Update': fk.onUpdate,
    };
  });

  const tablesSheet = schema.tables.map((t) => ({
    Table: t.name,
    Columns: t.columns.length,
    Indexes: t.indexes.length,
    'Primary Key': t.columns.filter((c) => c.primaryKey).map((c) => c.name).join(', '),
    Comment: t.comment || '',
  }));

  return { tablesSheet, columnsSheet, relationshipsSheet };
}

export function compileDataDictionaryCSV(schema: CanonicalSchema): string {
  const { columnsSheet } = buildDataDictionaryRows(schema);
  if (columnsSheet.length === 0) return '';
  const headers = Object.keys(columnsSheet[0]);
  const esc = (v: unknown) => {
    const s = String(v ?? '');
    return s.includes(',') || s.includes('"') || s.includes('\n')
      ? `"${s.replace(/"/g, '""')}"`
      : s;
  };
  return [
    headers.join(','),
    ...columnsSheet.map((row) =>
      headers.map((h) => esc((row as Record<string, unknown>)[h])).join(',')
    ),
  ].join('\n');
}

export function compileEnvConfig(
  dialect: SqlDialect,
  projectName: string,
  profile?: ConnectionProfile
): string {
  const host = profile?.host || 'localhost';
  const dbName = profile?.database || projectName.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  const user = profile?.username || 'app_user';
  const port =
    profile?.port ||
    (dialect === 'postgres'
      ? 5432
      : dialect === 'mysql' || dialect === 'mariadb'
        ? 3306
        : dialect === 'mssql'
          ? 1433
          : dialect === 'oracle'
            ? 1521
            : 0);

  const scheme =
    dialect === 'postgres'
      ? 'postgresql'
      : dialect === 'mariadb'
        ? 'mysql'
        : dialect;

  const url =
    dialect === 'sqlite'
      ? `file:./${dbName}.db`
      : `${scheme}://${user}:REPLACE_PASSWORD@${host}:${port}/${dbName}`;

  return `# DBForge Studio — Environment Connection Strings
# Target: ${projectName} (${dialect.toUpperCase()})

# Node.js (Prisma / Drizzle / TypeORM / pg / mysql2)
DATABASE_URL="${url}"
DB_HOST="${host}"
DB_PORT="${port}"
DB_NAME="${dbName}"
DB_USER="${user}"
DB_PASSWORD="REPLACE_PASSWORD"

# Python (SQLAlchemy / Django)
SQLALCHEMY_DATABASE_URI="${dialect === 'postgres' ? `postgresql+psycopg://${user}:REPLACE_PASSWORD@${host}:${port}/${dbName}` : dialect === 'mysql' || dialect === 'mariadb' ? `mysql+pymysql://${user}:REPLACE_PASSWORD@${host}:${port}/${dbName}` : url}"

# PHP (Laravel / PDO)
DB_CONNECTION="${dialect === 'postgres' ? 'pgsql' : dialect}"
DB_DATABASE="${dbName}"
DB_USERNAME="${user}"

# .NET (Entity Framework Core / ADO.NET)
ConnectionStrings__Default="${
    dialect === 'mssql'
      ? `Server=${host},${port};Database=${dbName};User Id=${user};Password=REPLACE_PASSWORD;TrustServerCertificate=True;`
      : dialect === 'postgres'
        ? `Host=${host};Port=${port};Database=${dbName};Username=${user};Password=REPLACE_PASSWORD;`
        : dialect === 'sqlite'
          ? `Data Source=./${dbName}.db;`
          : `Server=${host};Port=${port};Database=${dbName};Uid=${user};Pwd=REPLACE_PASSWORD;`
  }"`;
}
