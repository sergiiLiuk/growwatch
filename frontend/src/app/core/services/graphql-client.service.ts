import { Injectable } from '@angular/core';
import { HttpLink } from 'apollo-angular/http';
import { ApolloClient, ApolloLink, InMemoryCache } from '@apollo/client/core';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { onError } from '@apollo/client/link/error';
import { environment } from '../../../environments/environment';

/** Fired when the server says a signed-in request is Unauthorized (account deleted, token no longer valid). AuthService signs out. */
export const SESSION_ENDED_EVENT = 'gw-session-ended';

@Injectable({ providedIn: 'root' })
export class GraphQLClientService {
  readonly client: ApolloClient;

  constructor(httpLink: HttpLink) {
    this.client = new ApolloClient({
      link: ApolloLink.from([
        onError(({ error }) => {
          if (CombinedGraphQLErrors.is(error) && error.errors.some(e => e.message === 'Unauthorized')) {
            window.dispatchEvent(new Event(SESSION_ENDED_EVENT));
          }
        }),
        httpLink.create({ uri: environment.backendHttpUrl }),
      ]),
      cache: new InMemoryCache(),
    });
  }
}
