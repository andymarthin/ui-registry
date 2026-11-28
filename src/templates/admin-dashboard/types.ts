export type DashboardTimeframe = '7D' | '30D' | '90D';

export type NavSectionId =
  | 'overview'
  | 'analytics'
  | 'orders'
  | 'customers'
  | 'billing'
  | 'settings';

export interface NavItem {
  id: NavSectionId;
  label: string;
  group: 'Workspace' | 'Operations';
  badge?: string;
}

export interface KpiStat {
  id: string;
  label: string;
  value: string;
  delta: string;
  positive: boolean;
  sublabel: string;
  sparkline: number[];
  icon: 'revenue' | 'orders' | 'customers' | 'conversion';
}

export interface RevenuePoint {
  label: string;
  revenue: number;
  expenses: number;
  formattedRevenue: string;
  formattedExpenses: string;
  ordersCount: number;
}

export interface ChannelShare {
  id: string;
  name: string;
  sharePercent: number;
  revenue: string;
  growth: string;
}

export type OrderStatus = 'paid' | 'pending' | 'processing' | 'refunded';

export interface OrderRecord {
  id: string;
  customer: string;
  company: string;
  email: string;
  plan: string;
  amount: number;
  formattedAmount: string;
  status: OrderStatus;
  date: string;
  paymentMethod: string;
  region: string;
}

export interface ActivityItem {
  id: string;
  actor: string;
  actorInitials: string;
  action: string;
  target: string;
  timeAgo: string;
  category: 'billing' | 'team' | 'system' | 'security';
}

export interface NotificationItem {
  id: string;
  title: string;
  description: string;
  timeAgo: string;
  unread: boolean;
}

export interface TimeframeDashboardData {
  timeframeLabel: string;
  kpis: KpiStat[];
  revenueSeries: RevenuePoint[];
  channels: ChannelShare[];
}

export type AuthMode = 'sign-in' | 'sign-up' | 'reset';

export interface AuthFormValues {
  mode: AuthMode;
  email: string;
  password: string;
  fullName?: string;
  rememberMe?: boolean;
}

export interface AuthPanelProps {
  brandName: string;
  workspaceLabel: string;
  initialMode?: AuthMode;
  defaultEmail?: string;
  loading?: boolean;
  errorMessage?: string | null;
  successMessage?: string | null;
  onSubmit?: (values: AuthFormValues) => void | Promise<void>;
  onModeChange?: (mode: AuthMode) => void;
  onBackToDashboard?: () => void;
}

export interface AdminDashboardProps {
  brandName: string;
  workspaceLabel: string;
  pageTitle: string;
  pageSubtitle: string;
  userName: string;
  userRole: string;
  userInitials: string;
  navItems: NavItem[];
  defaultTimeframe?: DashboardTimeframe;
  datasets: Record<DashboardTimeframe, TimeframeDashboardData>;
  orders: OrderRecord[];
  activities: ActivityItem[];
  notifications: NotificationItem[];
  usage?: {
    summary: string;
    percent: number;
  };
  onUpgradePlan?: () => void;
  initialView?: 'dashboard' | 'auth';
  initialAuthMode?: AuthMode;
  onSignOut?: () => void;
  onAuthSubmit?: (values: AuthFormValues) => void | Promise<void>;
}
