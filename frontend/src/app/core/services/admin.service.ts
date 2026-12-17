import { Injectable } from '@angular/core';
import { ApolloClient, gql } from '@apollo/client/core';
import { Observable, defer } from 'rxjs';
import { GraphQLClientService } from './graphql-client.service';
import { SubscriptionTier } from './auth.service';
import { FeedbackContext, FeedbackType } from './feedback.service';

export interface FeedbackItem {
  id: string;
  email: string;
  type: FeedbackType;
  message: string;
  context: FeedbackContext | null;
  status: 'new' | 'done';
  createdAt: string;
  doneAt: string | null;
}
export type FeedbackFilter = 'new' | 'done' | 'all';
const FEEDBACK_FIELDS = `id email type message status createdAt doneAt context { appVersion page userAgent viewport language failedAction }`;
export const FEEDBACK_PAGE = 50;

export interface AdminUser {
  id: string;
  email: string;
  role: string;
  subscriptionTier: SubscriptionTier;
  createdAt: string;
  plantCount: number;
  lastActiveAt: string | null;
  emailVerified: boolean;
  /** Language saved in the user's settings; null when they never chose one. */
  locale: string | null;
}

/** Sign-ups and active users on one UTC day (superusers left out). */
export interface DayActivity { day: string; signups: number; active: number; }

export interface PlantIssueStat { key: string; count: number; resolved: number; }

export interface ReminderDay { day: string; notified: number; sent: number; undelivered: number; failed: number; }
/** Whether reminders are going out: the server's last check, push setup and the last 7 days (newest first). */
export interface ReminderHealth {
  lastPassAt: string | null;
  retrying: number;
  pushConfigured: boolean;
  heartbeatConfigured: boolean;
  devices: number;
  usersWithPush: number;
  days: ReminderDay[];
}
export interface UsageItem { name: string; count: number; users: number; }
export interface UsageReport { activeUsers: number; items: UsageItem[]; }
export interface FunnelStage { count: number; of: number; pending: number; target: number; }
export interface Funnel {
  start: string;
  signups: number;
  activation: FunnelStage;
  retention: FunnelStage;
  proInterest: FunnelStage;
  topFeatures: { feature: string | null; count: number }[];
  /** Waitlist wishes, newest first. */
  wishes: { text: string; joinedAt: string; locale: string | null }[];
  /** Most common names typed for Other crops. */
  topOtherCrops: { name: string; count: number }[];
}

const USER_FIELDS = `id email role subscriptionTier createdAt plantCount lastActiveAt emailVerified locale`;

@Injectable({ providedIn: 'root' })
export class AdminService {
  private apolloClient: ApolloClient;

  constructor(gqlClient: GraphQLClientService) {
    this.apolloClient = gqlClient.client;
  }

  allUsers(): Observable<AdminUser[]> {
    return defer(() =>
      this.apolloClient.query<{ allUsers: AdminUser[] }>({
        query: gql`query AllUsers { allUsers { ${USER_FIELDS} } }`,
        fetchPolicy: 'network-only',
      }).then(result => result.data?.allUsers ?? [])
    );
  }

  funnel(): Observable<Funnel> {
    return defer(() =>
      this.apolloClient.query<{ adminFunnel: Funnel }>({
        query: gql`query AdminFunnel {
          adminFunnel {
            start signups
            activation { count of pending target }
            retention { count of pending target }
            proInterest { count of pending target }
            topFeatures { feature count }
            wishes { text joinedAt locale }
            topOtherCrops { name count }
          }
        }`,
        fetchPolicy: 'network-only',
      }).then(r => r.data!.adminFunnel)
    );
  }

  /** How often each plant problem was logged, and how many were resolved. */
  plantIssueStats(): Observable<PlantIssueStat[]> {
    return defer(() =>
      this.apolloClient.query<{ adminPlantIssueStats: PlantIssueStat[] }>({
        query: gql`query AdminPlantIssueStats { adminPlantIssueStats { key count resolved } }`,
        fetchPolicy: 'network-only',
      }).then(r => r.data!.adminPlantIssueStats)
    );
  }

  /** Reminder delivery: last check, push setup, and the last 7 days. */
  reminderHealth(): Observable<ReminderHealth> {
    return defer(() =>
      this.apolloClient.query<{ adminReminderHealth: ReminderHealth }>({
        query: gql`query AdminReminderHealth { adminReminderHealth { lastPassAt retrying pushConfigured heartbeatConfigured devices usersWithPush days { day notified sent undelivered failed } } }`,
        fetchPolicy: 'network-only',
      }).then(r => r.data!.adminReminderHealth)
    );
  }

  /** Sign-ups and active users per day for the last `days` days, oldest first. */
  dailyActivity(days: number): Observable<DayActivity[]> {
    return defer(() =>
      this.apolloClient.query<{ adminDailyActivity: DayActivity[] }>({
        query: gql`query AdminDailyActivity($days: Int!) { adminDailyActivity(days: $days) { day signups active } }`,
        variables: { days },
        fetchPolicy: 'network-only',
      }).then(r => r.data!.adminDailyActivity)
    );
  }

  /** Page and feature use over the last `days` days. */
  usage(days: number): Observable<UsageReport> {
    return defer(() =>
      this.apolloClient.query<{ adminUsage: UsageReport }>({
        query: gql`query AdminUsage($days: Int!) { adminUsage(days: $days) { activeUsers items { name count users } } }`,
        variables: { days },
        fetchPolicy: 'network-only',
      }).then(r => r.data!.adminUsage)
    );
  }

  updateUser(userId: string, patch: { email?: string; role?: 'user' | 'superuser'; tier?: SubscriptionTier }): Observable<AdminUser> {
    return defer(() =>
      this.apolloClient.mutate<{ adminUpdateUser: AdminUser }>({
        mutation: gql`
          mutation AdminUpdateUser($userId: String!, $email: String, $role: String, $tier: String) {
            adminUpdateUser(userId: $userId, email: $email, role: $role, tier: $tier) { ${USER_FIELDS} }
          }
        `,
        variables: {
          userId,
          email: patch.email ?? null,
          role: patch.role ?? null,
          tier: patch.tier ?? null,
        },
      }).then(result => result.data!.adminUpdateUser)
    );
  }

  feedback(filter: FeedbackFilter, offset = 0): Observable<FeedbackItem[]> {
    return defer(() =>
      this.apolloClient.query<{ feedback: FeedbackItem[] }>({
        query: gql`query Feedback($status: String, $offset: Int, $limit: Int) { feedback(status: $status, offset: $offset, limit: $limit) { ${FEEDBACK_FIELDS} } }`,
        variables: { status: filter === 'all' ? null : filter, offset, limit: FEEDBACK_PAGE },
        fetchPolicy: 'network-only',
      }).then(r => r.data?.feedback ?? [])
    );
  }

  setFeedbackStatus(id: string, status: 'new' | 'done'): Observable<FeedbackItem> {
    return defer(() =>
      this.apolloClient.mutate<{ setFeedbackStatus: FeedbackItem }>({
        mutation: gql`mutation SetFeedbackStatus($id: ID!, $status: String!) { setFeedbackStatus(id: $id, status: $status) { ${FEEDBACK_FIELDS} } }`,
        variables: { id, status },
      }).then(r => r.data!.setFeedbackStatus)
    );
  }

  deleteUser(userId: string): Observable<boolean> {
    return defer(() =>
      this.apolloClient.mutate<{ adminDeleteUser: boolean }>({
        mutation: gql`
          mutation AdminDeleteUser($userId: String!) {
            adminDeleteUser(userId: $userId)
          }
        `,
        variables: { userId },
      }).then(result => result.data!.adminDeleteUser)
    );
  }
}
