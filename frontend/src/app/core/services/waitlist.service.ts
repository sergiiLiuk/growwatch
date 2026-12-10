import { Injectable } from '@angular/core';
import { ApolloClient, gql } from '@apollo/client/core';
import { Observable, defer } from 'rxjs';
import { GraphQLClientService } from './graphql-client.service';

/** `seasons` is no longer offered (kept for earlier answers, shown on Admin). */
export type ProFeature = 'photos' | 'shared' | 'report' | 'gardens' | 'ai' | 'seasons';
/** What Pro promises, in the order the card lists them. */
export const PRO_FEATURES: ProFeature[] = ['photos', 'shared', 'report', 'gardens', 'ai'];

export interface WaitlistEntry {
  joinedAt: string;
  topFeature: ProFeature | null;
  /** Every picked feature; empty = no preference. */
  features: ProFeature[];
  wish: string | null;
}

/** Longest wish the backend accepts. */
export const WISH_MAX_LENGTH = 500;

const MY_WAITLIST = gql`query MyWaitlist { myWaitlist { joinedAt topFeature features wish } }`;
const JOIN_WAITLIST = gql`
  mutation JoinWaitlist($features: [ProFeature!], $wish: String) {
    joinWaitlist(features: $features, wish: $wish) { joinedAt topFeature features wish }
  }
`;
const LEAVE_WAITLIST = gql`mutation LeaveWaitlist { leaveWaitlist }`;

@Injectable({ providedIn: 'root' })
export class WaitlistService {
  private client: ApolloClient;
  constructor(gql: GraphQLClientService) { this.client = gql.client; }

  my(): Observable<WaitlistEntry | null> {
    return defer(() =>
      this.client.query<{ myWaitlist: WaitlistEntry | null }>({ query: MY_WAITLIST, fetchPolicy: 'network-only' })
        .then(r => r.data?.myWaitlist ?? null)
    );
  }

  join(features: ProFeature[], wish: string | null = null): Observable<WaitlistEntry> {
    return defer(() =>
      this.client.mutate<{ joinWaitlist: WaitlistEntry }>({ mutation: JOIN_WAITLIST, variables: { features, wish } })
        .then(r => r.data!.joinWaitlist)
    );
  }

  leave(): Observable<boolean> {
    return defer(() =>
      this.client.mutate<{ leaveWaitlist: boolean }>({ mutation: LEAVE_WAITLIST })
        .then(r => r.data!.leaveWaitlist)
    );
  }
}
