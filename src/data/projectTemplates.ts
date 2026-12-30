import { createSampleProject } from './sampleProject';
import { createId, type DatabaseProject, type SqlDialect } from '../types/schema';

export type ProjectTemplateId = 'core_ledger' | 'ecommerce' | 'saas' | 'blank';

export interface ProjectTemplateMeta {
  id: ProjectTemplateId;
  name: string;
  tagline: string;
  defaultDialect: SqlDialect;
  tableCount: number;
  viewCount: number;
  enumCount: number;
  tags: string[];
}

export const PROJECT_TEMPLATES: ProjectTemplateMeta[] = [
  {
    id: 'core_ledger',
    name: 'Core Ledger',
    tagline: 'Retail banking accounts, transactions, customers, and compliance audit trail.',
    defaultDialect: 'postgres',
    tableCount: 5,
    viewCount: 1,
    enumCount: 2,
    tags: ['Fintech', 'Audit'],
  },
  {
    id: 'ecommerce',
    name: 'E-Commerce Store',
    tagline: 'Product catalog, categories, customer orders, line items, and payments.',
    defaultDialect: 'postgres',
    tableCount: 6,
    viewCount: 1,
    enumCount: 2,
    tags: ['Retail', 'Orders'],
  },
  {
    id: 'saas',
    name: 'SaaS Multi-Tenant',
    tagline: 'Organizations, team memberships, workspaces, tasks, and subscription billing.',
    defaultDialect: 'postgres',
    tableCount: 5,
    viewCount: 1,
    enumCount: 3,
    tags: ['B2B', 'Multi-tenant'],
  },
  {
    id: 'blank',
    name: 'Blank Database',
    tagline: 'Start with a clean canvas, ready for visual modeling or AI generation.',
    defaultDialect: 'postgres',
    tableCount: 0,
    viewCount: 0,
    enumCount: 0,
    tags: ['Empty'],
  },
];

function createEcommerceTemplate(now: string, dialect: SqlDialect, customName?: string): DatabaseProject {
  return {
    version: '1.0',
    id: createId('proj'),
    name: customName?.trim() || 'E-Commerce Store',
    description: 'Product catalog, orders, line items, and payment processing.',
    dialect,
    updatedAt: now,
    schema: {
      enums: [
        {
          id: 'enum_ec_order_status',
          name: 'order_status',
          values: ['PENDING', 'PAID', 'SHIPPED', 'DELIVERED', 'CANCELLED'],
        },
        {
          id: 'enum_ec_payment_status',
          name: 'payment_status',
          values: ['AUTHORIZED', 'CAPTURED', 'FAILED', 'REFUNDED'],
        },
      ],
      views: [
        {
          id: 'view_ec_order_totals',
          name: 'customer_order_summary',
          comment: 'Order counts and lifetime spend per customer.',
          query: `SELECT c.id AS customer_id, c.full_name, COUNT(o.id) AS order_count, COALESCE(SUM(o.total_amount), 0) AS lifetime_spend\nFROM customers c\nLEFT JOIN orders o ON o.customer_id = c.id\nGROUP BY c.id, c.full_name`,
        },
      ],
      groups: [
        {
          id: 'grp_ec_catalog',
          name: 'Catalog & Line Items',
          x: 36,
          y: 36,
          width: 970,
          height: 310,
          color: '#38BDF8',
        },
        {
          id: 'grp_ec_orders',
          name: 'Orders & Billing',
          x: 36,
          y: 375,
          width: 970,
          height: 325,
          color: '#10B981',
        },
      ],
      tables: [
        {
          id: 'tbl_ec_categories',
          name: 'categories',
          comment: 'Hierarchical product categories.',
          x: 60,
          y: 80,
          color: '#38BDF8',
          columns: [
            { id: 'col_ec_cat_id', name: 'id', type: 'INT', primaryKey: true, autoIncrement: true, notNull: true, unique: true },
            { id: 'col_ec_cat_name', name: 'name', type: 'VARCHAR', length: '100', primaryKey: false, autoIncrement: false, notNull: true, unique: true },
            { id: 'col_ec_cat_slug', name: 'slug', type: 'VARCHAR', length: '120', primaryKey: false, autoIncrement: false, notNull: true, unique: true },
          ],
          indexes: [],
          uniqueConstraints: [],
          checks: [],
        },
        {
          id: 'tbl_ec_products',
          name: 'products',
          comment: 'Sellable SKUs with inventory and unit pricing.',
          x: 380,
          y: 72,
          color: '#3B82F6',
          columns: [
            { id: 'col_ec_prod_id', name: 'id', type: 'BIGINT', primaryKey: true, autoIncrement: true, notNull: true, unique: true },
            { id: 'col_ec_prod_cat', name: 'category_id', type: 'INT', primaryKey: false, autoIncrement: false, notNull: true, unique: false },
            { id: 'col_ec_prod_sku', name: 'sku', type: 'VARCHAR', length: '48', primaryKey: false, autoIncrement: false, notNull: true, unique: true },
            { id: 'col_ec_prod_title', name: 'title', type: 'VARCHAR', length: '180', primaryKey: false, autoIncrement: false, notNull: true, unique: false },
            { id: 'col_ec_prod_price', name: 'unit_price', type: 'DECIMAL', length: '10,2', primaryKey: false, autoIncrement: false, notNull: true, unique: false, checkConstraint: 'unit_price >= 0' },
            { id: 'col_ec_prod_stock', name: 'stock_qty', type: 'INT', primaryKey: false, autoIncrement: false, notNull: true, unique: false, defaultValue: '0', checkConstraint: 'stock_qty >= 0' },
            { id: 'col_ec_prod_active', name: 'is_active', type: 'BOOLEAN', primaryKey: false, autoIncrement: false, notNull: true, unique: false, defaultValue: 'true' },
          ],
          indexes: [{ id: 'idx_ec_prod_cat', name: 'idx_products_category', columns: ['category_id'], unique: false, type: 'BTREE' }],
          uniqueConstraints: [],
          checks: [{ id: 'chk_ec_price_nonneg', name: 'chk_products_price_positive', expression: 'unit_price >= 0' }],
        },
        {
          id: 'tbl_ec_customers',
          name: 'customers',
          comment: 'Registered storefront shoppers.',
          x: 60,
          y: 420,
          color: '#10B981',
          columns: [
            { id: 'col_ec_cust_id', name: 'id', type: 'UUID', primaryKey: true, autoIncrement: false, notNull: true, unique: true },
            { id: 'col_ec_cust_email', name: 'email', type: 'VARCHAR', length: '180', primaryKey: false, autoIncrement: false, notNull: true, unique: true },
            { id: 'col_ec_cust_name', name: 'full_name', type: 'VARCHAR', length: '140', primaryKey: false, autoIncrement: false, notNull: true, unique: false },
            { id: 'col_ec_cust_country', name: 'country_code', type: 'VARCHAR', length: '2', primaryKey: false, autoIncrement: false, notNull: true, unique: false, defaultValue: "'US'" },
            { id: 'col_ec_cust_created', name: 'created_at', type: 'TIMESTAMP', primaryKey: false, autoIncrement: false, notNull: true, unique: false, defaultValue: 'CURRENT_TIMESTAMP' },
          ],
          indexes: [],
          uniqueConstraints: [],
          checks: [{ id: 'chk_ec_cust_cc', name: 'chk_customers_country_code', expression: 'LENGTH(country_code) = 2' }],
        },
        {
          id: 'tbl_ec_orders',
          name: 'orders',
          comment: 'Customer checkout orders.',
          x: 380,
          y: 416,
          color: '#F59E0B',
          columns: [
            { id: 'col_ec_ord_id', name: 'id', type: 'BIGINT', primaryKey: true, autoIncrement: true, notNull: true, unique: true },
            { id: 'col_ec_ord_cust', name: 'customer_id', type: 'UUID', primaryKey: false, autoIncrement: false, notNull: true, unique: false },
            { id: 'col_ec_ord_status', name: 'status', type: 'VARCHAR', length: '24', primaryKey: false, autoIncrement: false, notNull: true, unique: false, defaultValue: "'PENDING'", enumName: 'order_status' },
            { id: 'col_ec_ord_total', name: 'total_amount', type: 'DECIMAL', length: '12,2', primaryKey: false, autoIncrement: false, notNull: true, unique: false, checkConstraint: 'total_amount >= 0' },
            { id: 'col_ec_ord_placed', name: 'placed_at', type: 'TIMESTAMP', primaryKey: false, autoIncrement: false, notNull: true, unique: false, defaultValue: 'CURRENT_TIMESTAMP' },
          ],
          indexes: [{ id: 'idx_ec_ord_cust', name: 'idx_orders_customer_placed', columns: ['customer_id', 'placed_at'], unique: false, type: 'BTREE' }],
          uniqueConstraints: [],
          checks: [],
        },
        {
          id: 'tbl_ec_items',
          name: 'order_items',
          comment: 'Line items purchased inside an order.',
          x: 710,
          y: 80,
          color: '#A78BFA',
          columns: [
            { id: 'col_ec_item_id', name: 'id', type: 'BIGINT', primaryKey: true, autoIncrement: true, notNull: true, unique: true },
            { id: 'col_ec_item_order', name: 'order_id', type: 'BIGINT', primaryKey: false, autoIncrement: false, notNull: true, unique: false },
            { id: 'col_ec_item_prod', name: 'product_id', type: 'BIGINT', primaryKey: false, autoIncrement: false, notNull: true, unique: false },
            { id: 'col_ec_item_qty', name: 'quantity', type: 'INT', primaryKey: false, autoIncrement: false, notNull: true, unique: false, checkConstraint: 'quantity > 0' },
            { id: 'col_ec_item_price', name: 'unit_price', type: 'DECIMAL', length: '10,2', primaryKey: false, autoIncrement: false, notNull: true, unique: false, checkConstraint: 'unit_price >= 0' },
          ],
          indexes: [
            { id: 'idx_ec_item_order', name: 'idx_order_items_order', columns: ['order_id'], unique: false, type: 'BTREE' },
            { id: 'idx_ec_item_product', name: 'idx_order_items_product', columns: ['product_id'], unique: false, type: 'BTREE' },
          ],
          uniqueConstraints: [],
          checks: [{ id: 'chk_ec_item_qty', name: 'chk_order_items_qty_pos', expression: 'quantity > 0' }],
        },
        {
          id: 'tbl_ec_payments',
          name: 'payments',
          comment: 'Payment gateway capture and refund records.',
          x: 710,
          y: 420,
          color: '#EC4899',
          columns: [
            { id: 'col_ec_pay_id', name: 'id', type: 'BIGINT', primaryKey: true, autoIncrement: true, notNull: true, unique: true },
            { id: 'col_ec_pay_order', name: 'order_id', type: 'BIGINT', primaryKey: false, autoIncrement: false, notNull: true, unique: false },
            { id: 'col_ec_pay_provider', name: 'provider', type: 'VARCHAR', length: '40', primaryKey: false, autoIncrement: false, notNull: true, unique: false },
            { id: 'col_ec_pay_amount', name: 'amount', type: 'DECIMAL', length: '12,2', primaryKey: false, autoIncrement: false, notNull: true, unique: false, checkConstraint: 'amount > 0' },
            { id: 'col_ec_pay_status', name: 'status', type: 'VARCHAR', length: '24', primaryKey: false, autoIncrement: false, notNull: true, unique: false, enumName: 'payment_status' },
          ],
          indexes: [{ id: 'idx_ec_pay_order', name: 'idx_payments_order', columns: ['order_id'], unique: false, type: 'BTREE' }],
          uniqueConstraints: [],
          checks: [],
        },
      ],
      foreignKeys: [
        { id: 'fk_ec_prod_cat', name: 'fk_products_category', sourceTableId: 'tbl_ec_products', sourceColumn: 'category_id', targetTableId: 'tbl_ec_categories', targetColumn: 'id', cardinality: '1:N', onDelete: 'RESTRICT', onUpdate: 'CASCADE' },
        { id: 'fk_ec_ord_cust', name: 'fk_orders_customer', sourceTableId: 'tbl_ec_orders', sourceColumn: 'customer_id', targetTableId: 'tbl_ec_customers', targetColumn: 'id', cardinality: '1:N', onDelete: 'CASCADE', onUpdate: 'CASCADE' },
        { id: 'fk_ec_item_ord', name: 'fk_order_items_order', sourceTableId: 'tbl_ec_items', sourceColumn: 'order_id', targetTableId: 'tbl_ec_orders', targetColumn: 'id', cardinality: '1:N', onDelete: 'CASCADE', onUpdate: 'CASCADE' },
        { id: 'fk_ec_item_prod', name: 'fk_order_items_product', sourceTableId: 'tbl_ec_items', sourceColumn: 'product_id', targetTableId: 'tbl_ec_products', targetColumn: 'id', cardinality: '1:N', onDelete: 'RESTRICT', onUpdate: 'CASCADE' },
        { id: 'fk_ec_pay_ord', name: 'fk_payments_order', sourceTableId: 'tbl_ec_payments', sourceColumn: 'order_id', targetTableId: 'tbl_ec_orders', targetColumn: 'id', cardinality: '1:N', onDelete: 'CASCADE', onUpdate: 'CASCADE' },
      ],
    },
    sampleRows: {
      categories: [
        { id: 1, name: 'Audio', slug: 'audio' },
        { id: 2, name: 'Keyboards', slug: 'keyboards' },
        { id: 3, name: 'Accessories', slug: 'accessories' },
      ],
      products: [
        { id: 1, category_id: 1, sku: 'AUD-1001', title: 'Studio Monitor Headphones', unit_price: 249.0, stock_qty: 42, is_active: true },
        { id: 2, category_id: 2, sku: 'KEY-2040', title: 'Tactile Mechanical Keyboard', unit_price: 169.5, stock_qty: 19, is_active: true },
        { id: 3, category_id: 3, sku: 'ACC-3012', title: 'Braided USB-C Cable 2m', unit_price: 24.0, stock_qty: 180, is_active: true },
      ],
      customers: [
        { id: '1f2e3d4c-1111-4aaa-9bbb-111111111111', email: 'maya.lin@example.com', full_name: 'Maya Lin', country_code: 'US', created_at: '2026-09-12 11:20:00' },
        { id: '2f2e3d4c-2222-4aaa-9bbb-222222222222', email: 'liam.okafor@example.com', full_name: 'Liam Okafor', country_code: 'GB', created_at: '2026-10-03 14:45:00' },
      ],
      orders: [
        { id: 1001, customer_id: '1f2e3d4c-1111-4aaa-9bbb-111111111111', status: 'DELIVERED', total_amount: 273.0, placed_at: '2026-11-18 10:05:00' },
        { id: 1002, customer_id: '2f2e3d4c-2222-4aaa-9bbb-222222222222', status: 'PAID', total_amount: 169.5, placed_at: '2026-12-04 16:30:00' },
      ],
      order_items: [
        { id: 1, order_id: 1001, product_id: 1, quantity: 1, unit_price: 249.0 },
        { id: 2, order_id: 1001, product_id: 3, quantity: 1, unit_price: 24.0 },
        { id: 3, order_id: 1002, product_id: 2, quantity: 1, unit_price: 169.5 },
      ],
      payments: [
        { id: 501, order_id: 1001, provider: 'stripe', amount: 273.0, status: 'CAPTURED' },
        { id: 502, order_id: 1002, provider: 'stripe', amount: 169.5, status: 'CAPTURED' },
      ],
    },
    snapshots: [],
    connections: [],
  };
}

function createSaasTemplate(now: string, dialect: SqlDialect, customName?: string): DatabaseProject {
  return {
    version: '1.0',
    id: createId('proj'),
    name: customName?.trim() || 'SaaS Multi-Tenant',
    description: 'Workspace organizations, roles, tasks, and subscription plans.',
    dialect,
    updatedAt: now,
    schema: {
      enums: [
        { id: 'enum_ss_role', name: 'member_role', values: ['OWNER', 'ADMIN', 'MEMBER', 'VIEWER'] },
        { id: 'enum_ss_task', name: 'task_status', values: ['TODO', 'IN_PROGRESS', 'REVIEW', 'DONE'] },
        { id: 'enum_ss_plan', name: 'plan_tier', values: ['FREE', 'PRO', 'ENTERPRISE'] },
      ],
      views: [
        {
          id: 'view_ss_org_summary',
          name: 'org_task_summary',
          comment: 'Count of tasks grouped by organization and status.',
          query: `SELECT o.id AS organization_id, o.name, t.status, COUNT(t.id) AS task_count\nFROM organizations o\nLEFT JOIN projects p ON p.organization_id = o.id\nLEFT JOIN tasks t ON t.project_id = p.id\nGROUP BY o.id, o.name, t.status`,
        },
      ],
      groups: [
        { id: 'grp_ss_identity', name: 'Identity & Billing', x: 36, y: 36, width: 975, height: 320, color: '#A78BFA' },
        { id: 'grp_ss_work', name: 'Workspaces', x: 36, y: 385, width: 650, height: 300, color: '#3B82F6' },
      ],
      tables: [
        {
          id: 'tbl_ss_orgs',
          name: 'organizations',
          comment: 'Tenant workspaces.',
          x: 60,
          y: 80,
          color: '#A78BFA',
          columns: [
            { id: 'col_ss_org_id', name: 'id', type: 'UUID', primaryKey: true, autoIncrement: false, notNull: true, unique: true },
            { id: 'col_ss_org_name', name: 'name', type: 'VARCHAR', length: '140', primaryKey: false, autoIncrement: false, notNull: true, unique: false },
            { id: 'col_ss_org_slug', name: 'slug', type: 'VARCHAR', length: '80', primaryKey: false, autoIncrement: false, notNull: true, unique: true },
            { id: 'col_ss_org_plan', name: 'plan', type: 'VARCHAR', length: '24', primaryKey: false, autoIncrement: false, notNull: true, unique: false, defaultValue: "'FREE'", enumName: 'plan_tier' },
            { id: 'col_ss_org_created', name: 'created_at', type: 'TIMESTAMP', primaryKey: false, autoIncrement: false, notNull: true, unique: false, defaultValue: 'CURRENT_TIMESTAMP' },
          ],
          indexes: [],
          uniqueConstraints: [],
          checks: [],
        },
        {
          id: 'tbl_ss_members',
          name: 'members',
          comment: 'Users belonging to tenant organizations.',
          x: 390,
          y: 80,
          color: '#10B981',
          columns: [
            { id: 'col_ss_mem_id', name: 'id', type: 'BIGINT', primaryKey: true, autoIncrement: true, notNull: true, unique: true },
            { id: 'col_ss_mem_org', name: 'organization_id', type: 'UUID', primaryKey: false, autoIncrement: false, notNull: true, unique: false },
            { id: 'col_ss_mem_email', name: 'email', type: 'VARCHAR', length: '180', primaryKey: false, autoIncrement: false, notNull: true, unique: true },
            { id: 'col_ss_mem_name', name: 'full_name', type: 'VARCHAR', length: '120', primaryKey: false, autoIncrement: false, notNull: true, unique: false },
            { id: 'col_ss_mem_role', name: 'role', type: 'VARCHAR', length: '20', primaryKey: false, autoIncrement: false, notNull: true, unique: false, defaultValue: "'MEMBER'", enumName: 'member_role' },
          ],
          indexes: [{ id: 'idx_ss_mem_org', name: 'idx_members_org', columns: ['organization_id'], unique: false, type: 'BTREE' }],
          uniqueConstraints: [],
          checks: [],
        },
        {
          id: 'tbl_ss_subs',
          name: 'subscriptions',
          comment: 'Tenant billing subscription and seat limits.',
          x: 720,
          y: 80,
          color: '#F59E0B',
          columns: [
            { id: 'col_ss_sub_id', name: 'id', type: 'BIGINT', primaryKey: true, autoIncrement: true, notNull: true, unique: true },
            { id: 'col_ss_sub_org', name: 'organization_id', type: 'UUID', primaryKey: false, autoIncrement: false, notNull: true, unique: true },
            { id: 'col_ss_sub_plan', name: 'plan_tier', type: 'VARCHAR', length: '24', primaryKey: false, autoIncrement: false, notNull: true, unique: false, enumName: 'plan_tier' },
            { id: 'col_ss_sub_seats', name: 'seat_limit', type: 'INT', primaryKey: false, autoIncrement: false, notNull: true, unique: false, defaultValue: '5', checkConstraint: 'seat_limit > 0' },
            { id: 'col_ss_sub_mrr', name: 'monthly_price', type: 'DECIMAL', length: '10,2', primaryKey: false, autoIncrement: false, notNull: true, unique: false, checkConstraint: 'monthly_price >= 0' },
          ],
          indexes: [],
          uniqueConstraints: [],
          checks: [{ id: 'chk_ss_seats', name: 'chk_subscriptions_seat_limit', expression: 'seat_limit > 0' }],
        },
        {
          id: 'tbl_ss_projects',
          name: 'projects',
          comment: 'Scoped tenant projects.',
          x: 60,
          y: 428,
          color: '#3B82F6',
          columns: [
            { id: 'col_ss_prj_id', name: 'id', type: 'BIGINT', primaryKey: true, autoIncrement: true, notNull: true, unique: true },
            { id: 'col_ss_prj_org', name: 'organization_id', type: 'UUID', primaryKey: false, autoIncrement: false, notNull: true, unique: false },
            { id: 'col_ss_prj_name', name: 'name', type: 'VARCHAR', length: '140', primaryKey: false, autoIncrement: false, notNull: true, unique: false },
            { id: 'col_ss_prj_archived', name: 'is_archived', type: 'BOOLEAN', primaryKey: false, autoIncrement: false, notNull: true, unique: false, defaultValue: 'false' },
          ],
          indexes: [{ id: 'idx_ss_prj_org', name: 'idx_projects_org', columns: ['organization_id'], unique: false, type: 'BTREE' }],
          uniqueConstraints: [],
          checks: [],
        },
        {
          id: 'tbl_ss_tasks',
          name: 'tasks',
          comment: 'Trackable work items inside a project.',
          x: 390,
          y: 428,
          color: '#38BDF8',
          columns: [
            { id: 'col_ss_tsk_id', name: 'id', type: 'BIGINT', primaryKey: true, autoIncrement: true, notNull: true, unique: true },
            { id: 'col_ss_tsk_proj', name: 'project_id', type: 'BIGINT', primaryKey: false, autoIncrement: false, notNull: true, unique: false },
            { id: 'col_ss_tsk_assignee', name: 'assignee_member_id', type: 'BIGINT', primaryKey: false, autoIncrement: false, notNull: false, unique: false },
            { id: 'col_ss_tsk_title', name: 'title', type: 'VARCHAR', length: '180', primaryKey: false, autoIncrement: false, notNull: true, unique: false },
            { id: 'col_ss_tsk_status', name: 'status', type: 'VARCHAR', length: '24', primaryKey: false, autoIncrement: false, notNull: true, unique: false, defaultValue: "'TODO'", enumName: 'task_status' },
          ],
          indexes: [
            { id: 'idx_ss_tsk_proj', name: 'idx_tasks_project_status', columns: ['project_id', 'status'], unique: false, type: 'BTREE' },
            { id: 'idx_ss_tsk_assignee', name: 'idx_tasks_assignee', columns: ['assignee_member_id'], unique: false, type: 'BTREE' },
          ],
          uniqueConstraints: [],
          checks: [],
        },
      ],
      foreignKeys: [
        { id: 'fk_ss_mem_org', name: 'fk_members_org', sourceTableId: 'tbl_ss_members', sourceColumn: 'organization_id', targetTableId: 'tbl_ss_orgs', targetColumn: 'id', cardinality: '1:N', onDelete: 'CASCADE', onUpdate: 'CASCADE' },
        { id: 'fk_ss_sub_org', name: 'fk_subscriptions_org', sourceTableId: 'tbl_ss_subs', sourceColumn: 'organization_id', targetTableId: 'tbl_ss_orgs', targetColumn: 'id', cardinality: '1:1', onDelete: 'CASCADE', onUpdate: 'CASCADE' },
        { id: 'fk_ss_prj_org', name: 'fk_projects_org', sourceTableId: 'tbl_ss_projects', sourceColumn: 'organization_id', targetTableId: 'tbl_ss_orgs', targetColumn: 'id', cardinality: '1:N', onDelete: 'CASCADE', onUpdate: 'CASCADE' },
        { id: 'fk_ss_tsk_prj', name: 'fk_tasks_project', sourceTableId: 'tbl_ss_tasks', sourceColumn: 'project_id', targetTableId: 'tbl_ss_projects', targetColumn: 'id', cardinality: '1:N', onDelete: 'CASCADE', onUpdate: 'CASCADE' },
        { id: 'fk_ss_tsk_mem', name: 'fk_tasks_assignee', sourceTableId: 'tbl_ss_tasks', sourceColumn: 'assignee_member_id', targetTableId: 'tbl_ss_members', targetColumn: 'id', cardinality: '1:N', onDelete: 'SET NULL', onUpdate: 'CASCADE' },
      ],
    },
    sampleRows: {
      organizations: [
        { id: 'aa111111-1111-4111-8111-111111111111', name: 'Northwind Cloud', slug: 'northwind', plan: 'PRO', created_at: '2026-08-01 09:00:00' },
        { id: 'bb222222-2222-4222-8222-222222222222', name: 'Meridian Labs', slug: 'meridian', plan: 'ENTERPRISE', created_at: '2026-09-14 12:30:00' },
      ],
      members: [
        { id: 1, organization_id: 'aa111111-1111-4111-8111-111111111111', email: 'claire@northwind.dev', full_name: 'Claire Bennett', role: 'OWNER' },
        { id: 2, organization_id: 'bb222222-2222-4222-8222-222222222222', email: 'arjun@meridian.io', full_name: 'Arjun Mehta', role: 'ADMIN' },
      ],
      subscriptions: [
        { id: 1, organization_id: 'aa111111-1111-4111-8111-111111111111', plan_tier: 'PRO', seat_limit: 25, monthly_price: 99.0 },
        { id: 2, organization_id: 'bb222222-2222-4222-8222-222222222222', plan_tier: 'ENTERPRISE', seat_limit: 150, monthly_price: 499.0 },
      ],
      projects: [
        { id: 1, organization_id: 'aa111111-1111-4111-8111-111111111111', name: 'Platform v2', is_archived: false },
        { id: 2, organization_id: 'bb222222-2222-4222-8222-222222222222', name: 'Data Pipeline', is_archived: false },
      ],
      tasks: [
        { id: 1, project_id: 1, assignee_member_id: 1, title: 'Design role permissions', status: 'IN_PROGRESS' },
        { id: 2, project_id: 2, assignee_member_id: 2, title: 'Add nightly export job', status: 'TODO' },
      ],
    },
    snapshots: [],
    connections: [],
  };
}

export function createProjectFromTemplate(
  templateId: ProjectTemplateId,
  options?: { name?: string; dialect?: SqlDialect }
): DatabaseProject {
  const now = new Date().toISOString();
  const dialect = options?.dialect ?? 'postgres';

  if (templateId === 'ecommerce') {
    return createEcommerceTemplate(now, dialect, options?.name);
  }
  if (templateId === 'saas') {
    return createSaasTemplate(now, dialect, options?.name);
  }
  if (templateId === 'blank') {
    return {
      version: '1.0',
      id: createId('proj'),
      name: options?.name?.trim() || 'Untitled Database',
      description: 'Custom database schema.',
      dialect,
      updatedAt: now,
      schema: {
        tables: [],
        foreignKeys: [],
        enums: [],
        views: [],
        groups: [],
      },
      sampleRows: {},
      snapshots: [],
      connections: [],
    };
  }

  const sample = createSampleProject();
  return {
    ...sample,
    id: options?.name ? createId('proj') : sample.id,
    name: options?.name?.trim() || sample.name,
    dialect,
    updatedAt: now,
  };
}
