import { Injectable } from '@angular/core';
import { HttpLink } from 'apollo-angular/http';
import { ApolloClient, InMemoryCache } from '@apollo/client/core';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class GraphQLClientService {
  readonly client: ApolloClient;

  constructor(httpLink: HttpLink) {
    this.client = new ApolloClient({
      link: httpLink.create({ uri: environment.backendHttpUrl }),
      cache: new InMemoryCache(),
    });
  }
}
