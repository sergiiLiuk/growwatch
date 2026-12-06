import { makeExecutableSchema } from '@graphql-tools/schema';
import * as auth from '../modules/auth/typeDefs';
import * as authR from '../modules/auth/resolvers';
import * as account from '../modules/account/typeDefs';
import * as accountR from '../modules/account/resolvers';
import * as plants from '../modules/plants/typeDefs';
import * as plantsR from '../modules/plants/resolvers';
import * as reminders from '../modules/reminders/typeDefs';
import * as remindersR from '../modules/reminders/resolvers';
import * as settings from '../modules/settings/typeDefs';
import * as settingsR from '../modules/settings/resolvers';
import * as admin from '../modules/admin/typeDefs';
import * as adminR from '../modules/admin/resolvers';
import * as ai from '../modules/ai/typeDefs';
import * as aiR from '../modules/ai/resolvers';
import * as waitlist from '../modules/waitlist/typeDefs';
import * as waitlistR from '../modules/waitlist/resolvers';
import * as feedback from '../modules/feedback/typeDefs';
import * as feedbackR from '../modules/feedback/resolvers';
import * as places from '../modules/places/typeDefs';
import * as placesR from '../modules/places/resolvers';
import * as jobs from '../modules/jobs/typeDefs';
import * as jobsR from '../modules/jobs/resolvers';
import * as usage from '../modules/usage/typeDefs';
import * as usageR from '../modules/usage/resolvers';
import * as issues from '../modules/issues/typeDefs';
import * as issuesR from '../modules/issues/resolvers';

export function buildSchema() {
    return makeExecutableSchema({
        typeDefs: [auth.typeDefs, account.typeDefs, plants.typeDefs, reminders.typeDefs, settings.typeDefs, admin.typeDefs, ai.typeDefs, waitlist.typeDefs, feedback.typeDefs, places.typeDefs, jobs.typeDefs, usage.typeDefs, issues.typeDefs],
        resolvers: [authR.resolvers, accountR.resolvers, plantsR.resolvers, remindersR.resolvers, settingsR.resolvers, adminR.resolvers, aiR.resolvers, waitlistR.resolvers, feedbackR.resolvers, placesR.resolvers, jobsR.resolvers, usageR.resolvers, issuesR.resolvers],
    });
}
