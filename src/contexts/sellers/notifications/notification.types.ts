export interface NotificationRecord {
  id: string;
  user_id: string;
  type: string;
  title: string;
  body: string | null;
  url: string | null;
  data: Record<string, unknown>;
  read: boolean;
  created_at: Date;
}

export interface NotificationPayload {
  type: string;
  title: string;
  body?: string | null;
  url?: string | null;
  data?: Record<string, unknown> | null;
}

export interface NotificationCreatedEvent {
  notification: NotificationRecord;
}
