import { Injectable } from '@angular/core';
import { ApolloClient, gql } from '@apollo/client/core';
import { Observable, defer } from 'rxjs';
import { GraphQLClientService } from './graphql-client.service';

export type ProFeature = 'ai' | 'seasons' | 'photos' | 'report';
export const PRO_FEATURES: ProFeature[] = ['ai', 'seasons', 'photos', 'report'];

export interface WaitlistEntry {
  joinedAt: string;
  topFeature: ProFeature | null;
}

const MY_WAITLIST = gql`query MyWaitlist { myWaitlist { joinedAt topFeature } }`;
const JOIN_WAITLIST = gql`
  mutation JoinWaitlist($topFeature: ProFeature) { joinWaitlist(topFeature: $topFeature) { joinedAt topFeature } }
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

  join(topFeature: ProFeature | null): Observable<WaitlistEntry> {
    return defer(() =>
      this.client.mutate<{ joinWaitlist: WaitlistEntry }>({ mutation: JOIN_WAITLIST, variables: { topFeature } })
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
