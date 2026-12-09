import { Component, OnInit, OnDestroy, signal, computed, inject, effect, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgTemplateOutlet } from '@angular/common';
import { PullToRefreshDirective } from '../../shared/directives/pull-to-refresh.directive';
import { PlantService, Plant } from '../../core/services/plant.service';
import { calculateStreak } from '../../core/utils/streak';
import { WeatherService } from '../../core/services/weather.service';
import { GreenhouseJob, GreenhouseJobService, JOB_EMOJI, JOB_WARNING } from '../../core/services/greenhouse-job.service';
import { UserSettingsService } from '../../core/services/user-settings.service';
import { PlantActionService, DailyBriefing } from '../../core/services/plant-action.service';
import { briefingIsCurrent } from '../../core/utils/briefing';
import { ReminderService, PlantReminder, ReminderActionType } from '../../core/services/reminder.service';
import { analyzeForecast, RiskType } from '../../core/utils/weather-risk';
import dayjs from 'dayjs';
import { AuthService } from '../../core/services/auth.service';
import { daysAgo } from '../../core/utils/time';
import { IconComponent } from '../../shared/components/atoms/icon.component';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { LoadErrorComponent } from '../../shared/components/atoms/load-error.component';
import { LoadingComponent } from '../../shared/components/atoms/loading.component';
import { ToastService, reportFor } from '../../core/services/toast.service';
import { FeedbackService } from '../../core/services/feedback.service';
import { FeedbackAskCardComponent } from './feedback-ask-card.component';
import { InstallCardComponent } from './install-card.component';
import { IconButtonComponent } from '../../shared/components/icon-button/icon-button.component';

/** One icon per hazard, so several warnings in the weather card are easy to tell apart. */
const WARNING_EMOJI: Record<RiskType, string> = { frost: '❄️', heat: '🔥', wind: '💨' };

/** How long the "Watered · Undo" row stays before the task list reloads. */
const UNDO_MS = 5000;

import { PLANT_TYPE_STYLE } from '../../core/constants/plant-styles';
import { homeNextStep, formatReminderDay } from '../../core/utils/planting';
import { careStatusByPlant, careStatusLabel, dueReminders, overdueDays } from '../../core/utils/due';
import { SowingService } from '../../core/services/sowing.service';
import { UsageService } from '../../core/services/usage.service';
import { sowingOverview } from '../../core/utils/sowing';
import { pluralKey } from '../../core/utils/plural';
import { PlantIssueService } from '../../core/services/plant-issue.service';
import { followUpsDue, issueName } from '../../core/utils/issues';
import { PushService, pushResultMessage, pushUnsupportedKey } from '../../core/services/push.service';
import { InstallService } from '../../core/services/install.service';
import { homeNudge } from '../../core/utils/home-nudge';
import { STORAGE_KEYS } from '../../core/constants/storage-keys';

@Component({
  selector: 'app-home',
  imports: [NgTemplateOutlet, LoadingComponent, RouterLink, IconComponent, PullToRefreshDirective, TranslocoDirective, LoadErrorComponent, FeedbackAskCardComponent, IconButtonComponent, InstallCardComponent],
  template: `
    <div class="gw-page" gwPullToRefresh (gwPullRefresh)="reload()" *transloco="let t">

      <ng-template #jobItems>
            @for (row of jobRows(); track row.key) {
              <li class="flex items-center" [attr.data-testid]="'home-job-' + row.job.job">
                @if (jobDone()?.key === row.key) {
                  <div class="flex-1 flex flex-wrap items-center gap-x-2 px-4 py-3 min-h-16 text-small text-gw-green-dark bg-gw-green-light/50">
                    <span aria-hidden="true">✓</span> {{ t('jobs.done') }}
                    <span aria-hidden="true">·</span>
                    <button type="button" id="job-undo" (click)="undoJob()" class="btn-text font-medium underline underline-offset-2">{{ t('common.undo') }}</button>
                  </div>
                } @else {
                  <a routerLink="/forecast" class="flex-1 min-w-0 flex items-center gap-3 pl-4 pr-2 py-3 min-h-16 hover:bg-gw-surface-muted transition-colors">
                    <span class="w-10 h-10 rounded-full bg-gw-blue-light flex items-center justify-center text-title leading-none shrink-0" aria-hidden="true">{{ row.emoji }}</span>
                    <span class="flex-1 min-w-0">
                      <span class="block text-body font-medium text-gw-text">{{ row.title }}</span>
                      <span class="block text-small text-gw-muted">{{ row.detail }}</span>
                    </span>
                  </a>
                  <button type="button" (click)="markJobDone(row)" [disabled]="jobBusy()"
                          [attr.aria-label]="t('calendar.doneFor', { name: row.title })"
                          class="btn-primary px-3 mr-3 shrink-0">
                    {{ t('calendar.done') }}
                  </button>
                }
              </li>
            }
      </ng-template>

      <!-- Header; on phones the round button opens Settings (it isn't in the bottom bar) -->
      <div class="flex items-start justify-between gap-3 mb-5">
        <div class="flex-1 min-w-0">
          <h1 class="text-page font-semibold text-gw-text flex items-center gap-2">
            @if (greetingName()) {
              {{ t(greetingKey()) }}, {{ greetingName() }}!
            } @else {
              {{ t(greetingKey()) }}!
            }
            <span>🌿</span>
          </h1>
          <p class="font-body text-gw-muted mt-1" data-testid="home-summary">
            @if (dueItems().length > 0) {
              {{ t(pluralKey('home.tasksToday', dueItems().length), { n: dueItems().length }) }}@if (overdueCount() > 0) { · <span class="text-gw-red-dark">{{ t('home.overdueCount', { n: overdueCount() }) }}</span> }
            } @else {
              {{ t('home.subtitle') }}
            }
          </p>
        </div>
        <a routerLink="/settings" [attr.aria-label]="t('nav.settings')" data-testid="home-settings"
           class="lg:hidden w-11 h-11 rounded-full bg-gw-green-light text-gw-green-dark font-semibold text-lead flex items-center justify-center shrink-0 hover:bg-gw-green-mid transition-colors">
          @if (initial(); as i) { <span aria-hidden="true">{{ i }}</span> } @else { <app-icon name="settings" class="w-5 h-5" /> }
        </a>
      </div>

      <!-- Weather, right under the greeting -->
      @if (weatherService.locationMissing()) {
        <div class="bg-white shadow-gw-sm rounded-2xl p-4 mb-5">
          <p class="font-h2 text-gw-text"><span aria-hidden="true">📍</span> {{ t('home.locationMissingTitle') }}</p>
          <p class="font-body text-gw-muted mt-1">{{ t('home.locationMissingBody') }}</p>
          @if (locationError(); as err) {
            <p class="text-small text-gw-red-dark mt-2" role="alert">{{ err === 'denied' ? t('settings.locationDenied') : t('settings.locationUnavailable') }}</p>
          }
          <!-- Two equal halves on one row, also on small phones -->
          <div class="flex items-stretch gap-2 mt-3">
            <button type="button" (click)="useMyLocation()" [disabled]="locating()"
                    class="btn-primary flex-1 min-w-0 px-2">
              {{ locating() ? t('settings.locating') : t('settings.useMyLocation') }}
            </button>
            <a routerLink="/settings/location"
               class="btn-secondary flex-1 min-w-0 px-2">
              {{ t('home.chooseCity') }}
            </a>
          </div>
        </div>
      } @else {
      <!-- Weather and today's warnings in one card — tap to open the forecast -->
      <a routerLink="/forecast" data-testid="home-weather"
         class="block bg-white shadow-gw-sm rounded-2xl overflow-hidden mb-5 hover:shadow-gw-md transition-shadow">
        <div class="p-4">
          @if (weather(); as w) {
            <div class="flex items-center gap-3">
              <span class="text-title leading-none shrink-0" aria-hidden="true">{{ w.conditionIcon }}</span>
              <div class="flex-1 min-w-0">
                <div class="font-h2 text-gw-text truncate">{{ w.city || t('settings.yourLocation') }} · <span class="tabular-nums">{{ w.temperature }}°C</span></div>
                <div class="text-small text-gw-muted truncate">
                  {{ t(w.conditionKey) }}@if (w.tonightLow !== null && w.tonightLow !== undefined) { · {{ t('home.tonightLow') }} <span class="tabular-nums">{{ w.tonightLow }}°C</span> }@if (w.rainToday) { · {{ t('home.rainToday') }} <span class="tabular-nums">{{ rainLabel(w.rainToday) }} mm</span> }
                </div>
              </div>
              <app-icon name="chevron-right" class="w-4 h-4 text-gw-muted shrink-0" />
            </div>
          } @else {
            @if (weatherService.loading() || !userSettings.loaded()) {
              <app-loading label="home.loadingWeather" />
            } @else {
              <p class="font-body text-gw-muted text-center py-2">{{ t('home.weatherUnavailable') }}</p>
            }
          }
        </div>
        @for (w of weatherWarnings(); track w.id) {
          <div class="flex gap-3 px-4 py-3 border-t" [attr.data-testid]="'home-warning-' + w.type"
               [class.bg-gw-red-light]="w.severe" [class.border-gw-red-light]="w.severe"
               [class.bg-gw-amber-light]="!w.severe" [class.border-gw-amber-light]="!w.severe">
            <span class="text-title leading-none shrink-0" aria-hidden="true">{{ w.emoji }}</span>
            <div class="flex-1 min-w-0" [class.text-gw-red-dark]="w.severe" [class.text-gw-amber-dark]="!w.severe">
              <div class="text-body font-semibold">{{ w.title }}</div>
              <p class="text-small mt-0.5">{{ w.message }}</p>
            </div>
          </div>
        }
        @if (weatherAgoLabel()) {
          <p class="px-4 py-2 border-t border-gw-border text-right text-caption text-gw-muted">{{ weatherAgoLabel() }}</p>
        }
      </a>
      }

      <!-- Status: first planting / first reminder / caught up / needs attention -->
      @if (plantsError() && plants().length === 0) {
        <app-load-error (retry)="reload()" [report]="plantService.plantsErrorReport()" />
      } @else if (step().kind === 'noPlantings') {
        <div class="bg-white shadow-gw-sm rounded-2xl p-5 mb-5 flex items-start gap-4 border border-gw-green">
          <div class="w-10 h-10 rounded-full bg-gw-green-light flex items-center justify-center shrink-0">
            <app-icon name="plants" class="w-5 h-5 text-gw-green-dark" />
          </div>
          <div class="flex-1 min-w-0">
            <p class="font-h2 text-gw-green-dark">{{ t('home.setupTitle') }}</p>
            <p class="font-body text-gw-muted mt-1">{{ t('home.setupBody') }}</p>
            <a routerLink="/setup" class="btn-primary mt-3" data-testid="home-setup">{{ t('home.setupButton') }}</a>
            <a routerLink="/plants/new" class="mt-1 min-h-11 flex items-center text-body font-medium text-gw-green-dark">{{ t('home.setupSingle') }}</a>
          </div>
        </div>
      } @else if (reminderPlant(); as rp) {
        <div class="bg-white shadow-gw-sm rounded-2xl p-5 mb-5 flex items-start gap-4 border border-gw-green">
          <div class="w-10 h-10 rounded-full bg-gw-green-light flex items-center justify-center shrink-0 text-title" aria-hidden="true">💧</div>
          <div class="flex-1 min-w-0">
            <p class="font-h2 text-gw-green-dark">{{ t('home.setReminderTitle') }}</p>
            <p class="font-body text-gw-muted mt-1">{{ t('home.setReminderBody', { name: rp.name }) }}</p>
            <div class="flex flex-wrap items-center gap-2 mt-3">
              <a [routerLink]="['/plants', rp.id]" class="btn-primary">
                {{ t('home.setReminderButton') }}
              </a>
              <button type="button" class="btn-text" (click)="userSettings.snoozeReminderNudge()">
                {{ t('home.setReminderLater') }}
              </button>
            </div>
          </div>
        </div>
      } @else if (step().kind === 'caughtUp' && jobRows().length === 0) {
        <div class="mb-5 rounded-2xl py-4 pl-5 pr-2 flex items-start gap-4 shadow-gw-sm bg-gw-green-light" data-testid="home-caught-up">
          <div class="mt-1 w-12 h-12 rounded-full bg-white shadow-gw-sm flex items-center justify-center font-display-md shrink-0 text-gw-green-dark" aria-hidden="true">✓</div>
          <div class="flex-1 min-w-0 pt-1">
            <div class="font-h1 text-gw-green-dark">{{ t('home.allCaughtUp') }}</div>
            <p class="font-body mt-1 text-gw-green-dark">{{ nextLabel() || t('home.allCaughtUpBody') }}</p>
          </div>
          <app-icon-button label="home.hideCaughtUp" (click)="hideCaughtUp()" data-testid="home-caught-up-hide"><span aria-hidden="true">✕</span></app-icon-button>
        </div>
      } @else if (step().kind === 'attention') {
        <!-- Today: plant tasks (most overdue first) and greenhouse jobs from the forecast, in one list -->
        <section class="mb-5" aria-labelledby="home-tasks-heading" data-testid="home-today">
          <h2 id="home-tasks-heading" tabindex="-1" class="outline-none font-caption font-semibold text-gw-muted uppercase tracking-widest mb-3">{{ t('home.today') }}</h2>
          @if (dueItemsShown().length > 0) {
            <ul class="bg-white shadow-gw-sm rounded-2xl divide-y divide-gw-border overflow-hidden">
              @for (item of dueItemsShown(); track item.id) {
                <li class="flex items-center" [attr.data-testid]="'home-task-' + item.id">
                  @if (logged()?.itemId === item.id) {
                    <div class="flex-1 flex flex-wrap items-center gap-x-2 px-4 py-3 min-h-16 text-small text-gw-green-dark bg-gw-green-light/50">
                      <span aria-hidden="true">{{ item.emoji }}</span> {{ t('plantDetail.logged.' + item.actionType) }} · {{ item.plantName }}
                      <span aria-hidden="true">·</span>
                      <button type="button" id="home-undo" (click)="undo()" class="btn-text font-medium underline underline-offset-2">{{ t('common.undo') }}</button>
                    </div>
                  } @else {
                    <a [routerLink]="['/plants', item.plantId]"
                       class="flex-1 min-w-0 flex items-center gap-3 pl-4 pr-2 py-3 min-h-16 hover:bg-gw-surface-muted transition-colors">
                      <span class="w-10 h-10 rounded-full bg-gw-green-light flex items-center justify-center text-title leading-none shrink-0" aria-hidden="true">{{ item.plantEmoji }}</span>
                      <span class="flex-1 min-w-0">
                        <span class="block text-body font-medium text-gw-text truncate">{{ item.plantName }}</span>
                        <span class="block text-small truncate" [class.text-gw-red-dark]="item.overdueDays > 0" [class.text-gw-muted]="item.overdueDays === 0">@if (!item.canDone) { {{ item.actionLabel }} · }{{ item.dueLabel }}</span>
                      </span>
                    </a>
                    @if (item.canDone) {
                      <!-- The button names the action, so it reads as "do this", not as a done tick. -->
                      <button type="button" (click)="markDone(item)" [disabled]="busy().has(item.id)" [attr.aria-busy]="busy().has(item.id)"
                              [attr.aria-label]="t('calendar.doneFor', { name: item.actionLabel + ' ' + item.plantName })"
                              class="btn-primary px-3 mr-3 shrink-0">
                        <span aria-hidden="true">{{ item.emoji }}</span> {{ item.actionLabel }}
                      </button>
                    } @else {
                      <app-icon name="chevron-right" class="mr-4 w-4 h-4 text-gw-muted shrink-0" />
                    }
                  }
                </li>
              }
              <ng-container *ngTemplateOutlet="jobItems" />
            </ul>
            @if (dueItemsOverflow() > 0) {
              <a routerLink="/calendar" class="btn-text w-full mt-1">{{ t('home.viewAllTasks', { n: dueItems().length }) }}</a>
            }
          } @else {
            <p class="font-body text-gw-amber-dark">{{ t(pluralKey('home.needsAttentionBody', dueCount()), { n: dueCount() }) }}</p>
          }
          <div class="sr-only" aria-live="polite">{{ liveMessage() }}</div>
        </section>
      }

      <!-- Greenhouse jobs when there are no plant tasks (the list above holds them otherwise) -->
      @if (jobRows().length > 0 && step().kind !== 'attention') {
        <section class="mb-5" aria-labelledby="home-jobs-heading" data-testid="home-jobs">
          <h2 id="home-jobs-heading" tabindex="-1" class="outline-none font-caption font-semibold text-gw-muted uppercase tracking-widest mb-3">{{ t('home.today') }}</h2>
          <ul class="bg-white shadow-gw-sm rounded-2xl divide-y divide-gw-border overflow-hidden">
            <ng-container *ngTemplateOutlet="jobItems" />
          </ul>
        </section>
      }

      <!-- One tip at a time (see homeNudge): notifications, confirm email, install, feedback -->
      @switch (nudge()) {
        @case ('notifications') {
          <div class="bg-white shadow-gw-sm rounded-2xl p-5 mb-5 flex items-start gap-4 border border-gw-green" data-testid="home-push-nudge">
            <div class="w-10 h-10 rounded-full bg-gw-green-light flex items-center justify-center shrink-0 text-title" aria-hidden="true">🔔</div>
            <div class="flex-1 min-w-0">
              <p class="font-h2 text-gw-green-dark">{{ t('home.pushTitle') }}</p>
              <p class="font-body text-gw-muted mt-1">{{ t('home.pushBody') }}</p>
              @if (pushNote(); as note) {
                <p class="text-small text-gw-amber-dark mt-2" role="status">{{ t(note) }}</p>
              } @else {
                <button type="button" class="btn-primary mt-3" (click)="enablePush()" [disabled]="pushBusy()" data-testid="home-push-on">
                  {{ pushBusy() ? t('home.pushTurningOn') : t('home.pushButton') }}
                </button>
              }
            </div>
            <app-icon-button label="home.pushDismiss" (click)="dismissPushNudge()" data-testid="home-push-hide"><span aria-hidden="true">✕</span></app-icon-button>
          </div>
        }
        @case ('verify') {
            <div class="mb-5 rounded-xl bg-gw-amber-light px-3 py-2 flex items-center gap-3 shadow-gw-sm">
              <span class="font-caption text-gw-amber-dark flex-1 min-w-0 break-words">
                @if (resentVerification()) { {{ t('home.verifyEmailResent') }} }
                @else { {{ t('home.verifyEmailHintAddress', { email: auth.user()?.email ?? '' }) }} }
              </span>
              @if (!resentVerification()) {
                <button type="button" (click)="resendVerification()" [disabled]="resendingVerification()"
                        class="btn-text text-gw-amber-dark">
                  {{ resendingVerification() ? t('home.verifyEmailSending') : t('home.verifyEmailResend') }}
                </button>
              }
            </div>

        }
        @case ('install') { <app-install-card /> }
        @case ('feedback') { <app-feedback-ask-card /> }
      }

      <!-- Open plant problems with no news for a few days -->
      @if (followUps().length > 0) {
        <section class="mb-5" aria-labelledby="home-followup-heading" data-testid="home-followups">
          <h2 id="home-followup-heading" class="font-caption font-semibold text-gw-muted uppercase tracking-widest mb-3">{{ t('problems.homeTitle') }}</h2>
          <ul class="bg-white shadow-gw-sm rounded-2xl divide-y divide-gw-border overflow-hidden">
            @for (f of followUps(); track f.id) {
              <li class="px-4 py-3" [attr.data-testid]="'followup-' + f.id">
                <p class="text-body text-gw-text"><span aria-hidden="true">🩺</span> {{ f.question }}</p>
                <div class="flex flex-wrap items-center gap-2 mt-2">
                  <button type="button" class="btn-primary" [disabled]="followUpBusy()" (click)="followUpGone(f.id)" data-testid="followup-gone">{{ t('problems.gone') }}</button>
                  <button type="button" class="btn-secondary" [disabled]="followUpBusy()" (click)="followUpStill(f.id)" data-testid="followup-still">{{ t('problems.stillThere') }}</button>
                  <a [routerLink]="['/plants', f.plantId]" class="btn-text">{{ t('problems.sectionTitle') }}</a>
                </div>
              </li>
            }
          </ul>
        </section>
      }


      <!-- Sow this week: only while a sowing window is open -->
      @if (sowThisWeek().length > 0) {
        <section class="mb-5" aria-labelledby="home-sow-heading" data-testid="home-sow">
          <div class="flex items-center justify-between mb-3">
            <h2 id="home-sow-heading" class="font-caption font-semibold text-gw-muted uppercase tracking-widest">{{ t('sow.homeTitle') }}</h2>
            <a routerLink="/calendar" [queryParams]="{ view: 'sow' }" class="btn-text">{{ t('sow.seeAll') }}</a>
          </div>
          <ul class="bg-white shadow-gw-sm rounded-2xl divide-y divide-gw-border overflow-hidden">
            @for (s of sowThisWeek(); track s.crop) {
              <li class="flex items-center gap-3 pl-4 pr-3 py-3 min-h-16">
                <span class="w-10 h-10 rounded-full bg-gw-green-light flex items-center justify-center text-title leading-none shrink-0" aria-hidden="true">{{ s.emoji }}</span>
                <span class="flex-1 min-w-0">
                  <span class="block text-body font-medium text-gw-text truncate">{{ s.name }}</span>
                  <span class="block text-small text-gw-muted truncate">{{ s.stepLabel }}</span>
                </span>
                <a [routerLink]="['/plants/new']" [queryParams]="{ crop: s.crop, from: 'seed' }" class="btn-primary px-3 shrink-0" (click)="usage.track('home.sowTap')"
                   [attr.aria-label]="t('sow.sowFor', { crop: s.name })">{{ t('sow.sowButton') }}</a>
              </li>
            }
          </ul>
        </section>
      }

      <!-- AI brief — accounts whose plan includes the ai feature -->
      @if (auth.hasFeature('ai') && currentBriefing(); as b) {
        <div class="mb-5 rounded-2xl bg-gw-green-light p-4 shadow-gw-sm">
          <div class="flex items-center justify-between mb-1.5">
            <div class="flex items-center gap-2">
              <span>✨</span>
              <span class="font-caption font-semibold tracking-widest uppercase text-gw-green-dark/70">
                {{ b.cycle === 'morning' ? t('home.morningBrief') : t('home.eveningBrief') }}
              </span>
            </div>
            <span class="font-caption text-gw-green-dark/50 tabular-nums">{{ formatBriefingTime(b.generatedAt) }}</span>
          </div>
          <p class="font-body text-gw-green-dark leading-relaxed">{{ b.overview }}</p>
        </div>
      }

      <!-- Plants strip -->
      <div class="mb-5">
        <p class="font-caption font-semibold text-gw-muted uppercase tracking-widest mb-3">{{ t('nav.plants') }}</p>
        <div class="flex gap-3 overflow-x-auto sm:flex-wrap sm:overflow-visible pb-1 -mx-1 px-1" style="scrollbar-width:none">
          @for (plant of plants(); track plant.id) {
            <a [routerLink]="['/plants', plant.id]"
               class="relative flex-shrink-0 w-32 bg-white shadow-gw-sm rounded-2xl p-3 flex flex-col items-center gap-2 text-center hover:shadow-gw-md transition-shadow">
              <span class="text-4xl leading-none mt-2">{{ plantEmoji(plant) }}</span>
              <span class="font-h2 text-gw-text w-full line-clamp-2 break-words leading-tight">{{ plant.name }}</span>
              @if (plantStatus().get(plant.id); as st) {
                <span class="text-caption font-semibold" [class.text-gw-red-dark]="st.overdue" [class.text-gw-green-dark]="!st.overdue"
                      [attr.data-testid]="'plant-status-' + plant.id">{{ st.label }}</span>
              } @else {
                <span class="inline-flex items-center gap-1 text-caption text-gw-muted bg-gw-parchment rounded-full px-2 py-0.5">
                  <span>📅</span>{{ t('home.dayN', { n: plantDays(plant) }) }}
                </span>
              }
            </a>
          }
          <a routerLink="/plants/new"
             class="flex-shrink-0 w-32 bg-white rounded-2xl p-3 flex flex-col items-center justify-center gap-2 text-center hover:bg-gw-green-light/20 transition-colors"
             style="border: 1.5px dashed var(--color-gw-border)">
            <span class="font-display-md text-gw-green">+</span>
            <span class="font-caption text-gw-muted">{{ t('home.addPlant') }}</span>
          </a>
        </div>
      </div>

    </div>
  `,
})
export class HomeComponent implements OnInit, OnDestroy {
  private briefingRequested = false;

  constructor() {
    // Fetch the AI briefing once, as soon as the plan includes the ai feature (the server may confirm it after first paint).
    effect(() => {
      if (!this.auth.hasFeature('ai')) return;
      untracked(() => {
        if (this.briefingRequested) return;
        this.briefingRequested = true;
        this.plantActions.getDailyBriefing().subscribe({ next: b => this.briefing.set(b), error: () => {} });
      });
    });
  }

  readonly pluralKey = pluralKey;
  readonly plantService = inject(PlantService);
  weatherService = inject(WeatherService);
  readonly userSettings = inject(UserSettingsService);
  private plantActions = inject(PlantActionService);
  private reminderService = inject(ReminderService);
  private transloco = inject(TranslocoService);
  private toast = inject(ToastService);
  readonly feedback = inject(FeedbackService);
  auth = inject(AuthService);

  // ── Greenhouse jobs ───────────────────────────────────────────────────────

  readonly jobService = inject(GreenhouseJobService);
  jobBusy = signal(false);
  /** The job just marked done; it shows "Done · Undo" for UNDO_MS. */
  jobDone = signal<{ key: string; job: GreenhouseJob } | null>(null);
  private jobUndoTimer?: ReturnType<typeof setTimeout>;

  jobRows = computed(() => {
    this.localeKey();
    const done = this.jobDone();
    // A job that restates a weather warning shown on Home (frost, wind, heat) is left out: one card per hazard.
    const warned = new Set(this.weatherWarnings().map(w => w.type));
    const jobs = this.jobService.jobs().filter(j => !warned.has(JOB_WARNING[j.job] ?? ''));
    const list = done && !jobs.some(j => `${j.job}-${j.day}` === done.key) ? [...jobs, done.job] : jobs;
    return list.map(j => ({
      key: `${j.job}-${j.day}`,
      job: j,
      emoji: JOB_EMOJI[j.job],
      title: this.transloco.translate('jobs.' + j.job + '.title'),
      detail: this.transloco.translate('jobs.' + j.job + '.detail', { n: Math.round(j.value) }),
    }));
  });

  async markJobDone(row: { key: string; job: GreenhouseJob }) {
    if (this.jobBusy()) return;
    this.jobBusy.set(true);
    try {
      await this.jobService.markDone(row.job);
      clearTimeout(this.jobUndoTimer);
      this.jobDone.set({ key: row.key, job: row.job });
      this.usage.track('home.jobDone');
      this.jobService.jobs.update(list => list.filter(j => `${j.job}-${j.day}` !== row.key));
      setTimeout(() => document.getElementById('job-undo')?.focus(), 0);
      this.jobUndoTimer = setTimeout(() => this.jobDone.set(null), UNDO_MS);
    } catch (err) {
      console.error('Failed to mark job done:', err);
      this.toast.error('common.saveFailed', undefined, reportFor('markJobDone', err));
    } finally {
      this.jobBusy.set(false);
    }
  }

  async undoJob() {
    const d = this.jobDone();
    if (!d) return;
    clearTimeout(this.jobUndoTimer);
    this.jobDone.set(null);
    try {
      await this.jobService.undo(d.job);
    } catch (err) {
      console.error('Failed to undo job:', err);
      this.toast.error('common.saveFailed');
    }
    this.jobService.load();
  }

  /** Re-fetch plants, streak, weather and reminders. Wired to pull-to-refresh. */
  reload() {
    this.jobService.load();
    this.plantService.reload();
    this.plantActions.listAll(200).subscribe(list => this.streakDays.set(calculateStreak(list.map(a => a.createdAt))));
    this.fetchWeatherAndMarkTime();
    this.weatherService.fetchForecast();
    this.loadReminders();
  }

  private loadReminders() {
    this.reminderService.list().subscribe({
      next: list => this.allReminders.set(list),
      error: err => {
        console.error('Failed to load reminders:', err);
        this.toast.error('common.loadFailedBody', undefined, reportFor('loadReminders', err));
      },
    });
  }

  // Cross-plant care streak — refreshed on init; recomputed when actions change.
  streakDays = signal(0);

  // Email verification banner: visible only when the signed-in user hasn't verified.
  emailVerified = computed(() => this.auth.user()?.emailVerified ?? true);
  resendingVerification = signal(false);
  resentVerification = signal(false);

  async resendVerification() {
    if (this.resendingVerification()) return;
    this.resendingVerification.set(true);
    try {
      await this.auth.requestEmailVerification();
      this.resentVerification.set(true);
    } catch (err) {
      console.error('Resend verification failed:', err);
    } finally {
      this.resendingVerification.set(false);
    }
  }
  briefing = signal<DailyBriefing | null>(null);

  /** Today's brief while it still fits the time of day (morning until noon, evening for the rest of the day). */
  currentBriefing(): DailyBriefing | null {
    const b = this.briefing();
    return b && briefingIsCurrent(b) ? b : null;
  }

  formatBriefingTime(d: Date): string {
    return dayjs(d).format('HH:mm');
  }
  rainLabel(mm: number | null): string {
    this.localeKey();
    return mm === null ? '–' : new Intl.NumberFormat(this.transloco.getActiveLang(), { maximumFractionDigits: 1 }).format(mm);
  }

  private localeKey = signal(this.transloco.getActiveLang());
  private weatherTimer?: ReturnType<typeof setInterval>;

  plants = this.plantService.plants;
  plantsLoading = this.plantService.plantsLoading;
  plantsError = this.plantService.plantsError;
  weather = this.weatherService.weather;

  /** Today's frost/heat/wind warnings from the forecast, respecting the user's thresholds and toggle. */
  weatherWarnings = computed(() => {
    this.localeKey();
    if (!this.userSettings.effectiveAlertsEnabled()) return [];
    const forecast = this.weatherService.forecast();
    if (!forecast || forecast.length === 0) return [];
    const today = analyzeForecast(forecast, {
      frost: this.userSettings.effectiveFrostThreshold(),
      heat: this.userSettings.effectiveHeatThreshold(),
      wind: this.userSettings.effectiveWindThreshold(),
    })[0];
    if (!today) return [];
    const t = (key: string, params?: Record<string, any>) => this.transloco.translate(key, params);
    return today.messages.map(m => ({
      id: `${today.date}-${m.type}`,
      type: m.type as string,
      emoji: WARNING_EMOJI[m.type],
      severe: m.severity === 'severe',
      title: t(`forecast.alert.${m.type}Title`),
      message: t(m.bodyKey, m.bodyParams) + ' ' + t(m.actionKey),
    }));
  });

  // ── Plant problems: "Is the powdery mildew on Tomatoes better?" ─────────────────

  private issueService = inject(PlantIssueService);
  followUpBusy = signal(false);

  followUps = computed(() => {
    this.localeKey();
    const t = (key: string, params?: Record<string, unknown>) => this.transloco.translate(key, params);
    const byId = new Map(this.plants().map(p => [p.id, p]));
    return followUpsDue(this.issueService.issues(), new Set(byId.keys()), new Date(this.now())).slice(0, 3).map(i => ({
      id: i.id,
      plantId: i.plantId,
      question: t('problems.followUp', { problem: issueName(i, t).toLocaleLowerCase(this.transloco.getActiveLang()), plant: byId.get(i.plantId)!.name }),
    }));
  });

  async followUpGone(id: string) { await this.followUpAction(() => this.issueService.setStatus(id, 'resolved'), 'home.problemGone'); }
  async followUpStill(id: string) { await this.followUpAction(() => this.issueService.postponeFollowUp(id), 'home.problemStillThere'); }

  private async followUpAction(action: () => Promise<unknown>, event: 'home.problemGone' | 'home.problemStillThere') {
    if (this.followUpBusy()) return;
    this.followUpBusy.set(true);
    try { await action(); this.usage.track(event); }
    catch (err) { console.error('Problem follow-up failed:', err); this.toast.error('problems.saveFailed', undefined, reportFor('problemFollowUp', err)); }
    finally { this.followUpBusy.set(false); }
  }

  // ── Sow this week ─────────────────────────────────────────────────────────────

  private sowing = inject(SowingService);
  readonly usage = inject(UsageService);

  /** Up to 3 crops whose sowing window is open now, the grower's own crops first. */
  sowThisWeek = computed(() => {
    this.localeKey();
    const settings = this.sowing.settings();
    if (!settings) return [];
    const mine = new Set([...this.plants(), ...this.plantService.archivedPlants()].map(p => p.type));
    const greenhouse = this.sowing.setup() !== 'outdoor';
    // One row per crop (a crop can have indoor and direct windows open at once).
    const seen = new Set<string>();
    return sowingOverview(settings.lastFrost, this.sowing.setup(), dayjs(this.now()), mine).sowNow
      .filter(w => !seen.has(w.crop) && !!seen.add(w.crop))
      .slice(0, 3)
      .map(w => ({
        crop: w.crop,
        name: this.plantService.getTypeLabel(w.crop),
        emoji: PLANT_TYPE_STYLE[w.crop]?.emoji ?? '🌱',
        stepLabel: this.transloco.translate('sow.step.' + (w.step === 'indoors' ? 'indoors' : greenhouse ? 'directGreenhouse' : 'directOutdoor')),
      }));
  });

  // ── Plants ────────────────────────────────────────────────────────────────────

  plantEmoji(plant: Plant): string {
    return PLANT_TYPE_STYLE[plant.type]?.emoji ?? '🌱';
  }

  plantDays(plant: Plant): number {
    return daysAgo(plant.plantedDate);
  }

  // ── Header helpers ────────────────────────────────────────────────────────────

  /** Translation key for the time-of-day greeting. Re-evaluates when `now` ticks. */
  greetingKey = computed(() => {
    const h = new Date(this.now()).getHours();
    if (h < 5) return 'home.greeting.night';
    if (h < 12) return 'home.greeting.morning';
    if (h < 18) return 'home.greeting.afternoon';
    return 'home.greeting.evening';
  });

  /** User's display name from settings (returns empty string when not set). */
  greetingName = computed(() => (this.userSettings.name() ?? '').trim());
  /** First letter of the name (or email) on the Settings button; a gear when there is neither. */
  initial = computed(() => (this.greetingName() || this.auth.user()?.email || '').trim().charAt(0).toLocaleUpperCase());


  /** Wall-clock tick (every 30 s) used by greeting + weather-ago labels. */
  private now = signal(Date.now());
  private weatherFetchedAt = signal<number | null>(null);
  private nowTimer?: ReturnType<typeof setInterval>;

  /** "Updated N min ago" label for the weather card. */
  weatherAgoLabel = computed(() => {
    const fetched = this.weatherFetchedAt();
    if (!fetched) return '';
    const ms = this.now() - fetched;
    const minutes = Math.floor(ms / 60_000);
    if (minutes < 1) return this.transloco.translate('home.updatedJustNow');
    if (minutes < 60) return this.transloco.translate('home.updatedMinutesAgo', { n: minutes });
    const hours = Math.floor(minutes / 60);
    return this.transloco.translate('home.updatedHoursAgo', { n: hours });
  });

  // ── Greenhouse status (caught up vs. needs attention) ────────────────────────

  /** null until the reminder list has loaded; stays null if loading fails. */
  private allReminders = signal<PlantReminder[] | null>(null);

  /** Archived plants keep their reminders; only those of active plants count. */
  private activePlantIds = computed(() => new Set(this.plants().map(p => p.id)));

  private dueRemindersToday = computed(() =>
    dueReminders(this.allReminders() ?? [], this.activePlantIds(), dayjs(this.now())));

  dueCount = computed(() => this.dueRemindersToday().length);

  /** Resolved due reminders for the attention card: which plant + which action, linkable. */
  dueItems = computed(() => {
    this.localeKey();
    const byId = new Map(this.plants().map(p => [p.id, p]));
    const actionLabels: Record<ReminderActionType, string> = {
      water: this.transloco.translate('home.reminderWater'),
      fertilize: this.transloco.translate('home.reminderFertilize'),
      note: this.transloco.translate('home.reminderNote'),
    };
    const actionEmoji: Record<ReminderActionType, string> = { water: '💧', fertilize: '🌱', note: '📝' };
    const now = dayjs(this.now());
    return this.dueRemindersToday()
      .map(r => {
        const plant = byId.get(r.plantId);
        if (!plant) return null;
        const overdue = overdueDays(r, now);
        return {
          id: r.id,
          plantId: r.plantId,
          plantName: plant.name,
          plantEmoji: this.plantEmoji(plant),
          actionType: r.actionType,
          // A note needs text, so it opens the plant instead of a one-tap Done.
          canDone: r.actionType !== 'note',
          emoji: actionEmoji[r.actionType],
          actionLabel: actionLabels[r.actionType],
          overdueDays: overdue,
          dueLabel: overdue > 0
            ? this.transloco.translate('home.reminderOverdue', { n: overdue })
            : this.transloco.translate('home.reminderDueToday'),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      // Most overdue first.
      .sort((a, b) => b.overdueDays - a.overdueDays);
  });

  /** First few due items shown as rows; the rest are summarized with a "+N more" line. */
  dueItemsShown = computed(() => this.dueItems().slice(0, 3));
  dueItemsOverflow = computed(() => Math.max(0, this.dueItems().length - 3));

  /** Due items whose day has already passed (for "3 tasks today · 1 overdue"). */
  overdueCount = computed(() => this.dueItems().filter(i => i.overdueDays > 0).length);

  // ── Done / Undo on a task row ─────────────────────────────────────────────

  /** Rows with a log request in flight. */
  busy = signal<ReadonlySet<string>>(new Set());
  /** The row just marked done; it shows "Watered · Undo" for UNDO_MS, then the list reloads. */
  logged = signal<{ itemId: string; actionId: string; type: ReminderActionType } | null>(null);
  private undoTimer?: ReturnType<typeof setTimeout>;

  liveMessage = computed(() => {
    this.localeKey();
    const l = this.logged();
    return l ? this.transloco.translate('plantDetail.logged.' + l.type) : '';
  });

  markDone(item: { id: string; plantId: string; actionType: ReminderActionType }) {
    if (this.busy().has(item.id) || item.actionType === 'note') return;
    this.setBusy(item.id, true);
    this.plantActions.log(item.plantId, item.actionType).subscribe({
      next: action => {
        this.setBusy(item.id, false);
        this.finishUndo(false);
        this.logged.set({ itemId: item.id, actionId: action.id, type: item.actionType });
        this.usage.track('home.taskDone');
        setTimeout(() => document.getElementById('home-undo')?.focus(), 0);
        this.undoTimer = setTimeout(() => this.finishUndo(true), UNDO_MS);
      },
      error: err => {
        console.error('Failed to log from Home:', err);
        this.setBusy(item.id, false);
        this.toast.error('common.saveFailed', undefined, reportFor('logCare', err));
      },
    });
  }

  undo() {
    const l = this.logged();
    if (!l) return;
    this.finishUndo(false);
    this.plantActions.remove(l.actionId).subscribe({
      next: () => this.loadReminders(),
      error: err => { console.error('Undo failed:', err); this.toast.error('common.deleteFailed'); this.loadReminders(); },
    });
  }

  /** Hides the undo row; with reload, fetches the reminders the log moved forward. */
  private finishUndo(reload: boolean) {
    clearTimeout(this.undoTimer);
    if (!this.logged()) return;
    const hadFocus = document.activeElement?.id === 'home-undo';
    this.logged.set(null);
    if (hadFocus) setTimeout(() => document.getElementById('home-tasks-heading')?.focus(), 0);
    if (reload) this.loadReminders();
  }

  private setBusy(id: string, on: boolean) {
    this.busy.update(prev => { const next = new Set(prev); if (on) next.add(id); else next.delete(id); return next; });
  }

  // ── Status line on each plant card ────────────────────────────────────────

  /**
   * "Water overdue" / "Fertilize today" / "Water tomorrow" per plant, from its
   * enabled reminders: the most overdue due one, else the soonest coming today
   * or tomorrow. Plants with nothing that soon get no status (the card shows its day).
   */
  plantStatus = computed(() => {
    this.localeKey();
    const t = (key: string, params?: Record<string, unknown>) => this.transloco.translate(key, params);
    const out = new Map<string, { label: string; overdue: boolean }>();
    for (const [plantId, s] of careStatusByPlant(this.allReminders() ?? [], this.activePlantIds(), dayjs(this.now()))) {
      out.set(plantId, { label: careStatusLabel(s, t), overdue: s.when === 'overdue' });
    }
    return out;
  });

  /**
   * The one-time feedback card: early access, the server says it is due, plants and
   * reminders have loaded, and neither the first-planting nor the set-a-reminder card shows
   * (after "Not now" on that card the status is hidden, and the feedback card may show).
   */
  showFeedbackAsk = computed(() =>
    this.feedback.earlyAccess && this.feedback.askDue()
    && this.plants().length > 0 && this.allReminders() !== null && this.step().kind !== 'noReminders');

  private push = inject(PushService);
  private install = inject(InstallService);
  private pushNudgeDismissed = signal(readFlag(STORAGE_KEYS.PUSH_NUDGE_DISMISSED));
  pushBusy = signal(false);
  /** Why notifications can't be turned on here (blocked, unsupported, iPhone without install); replaces the button. */
  pushNote = signal<string | null>(null);

  /** The one tip below today's tasks; see homeNudge. */
  nudge = computed(() => homeNudge({
    locationMissing: this.weatherService.locationMissing(),
    hasReminders: (this.allReminders() ?? []).some(r => r.enabled),
    pushEnabled: this.push.enabled(),
    pushKnown: this.push.known(),
    pushNudgeDismissed: this.pushNudgeDismissed(),
    emailVerified: this.emailVerified(),
    installAvailable: this.plants().length > 0 && this.install.mode() !== null,
    feedbackDue: this.showFeedbackAsk(),
  }));

  /** "Turn on notifications": ask right from the tap (browsers ignore later requests). */
  async enablePush() {
    if (!this.push.isSupported()) { this.pushNote.set(pushUnsupportedKey()); return; }
    this.pushBusy.set(true);
    const result = await this.push.subscribe();
    this.pushBusy.set(false);
    if (result === 'granted') this.toast.success('home.pushOnToast');
    else this.pushNote.set(pushResultMessage(result));
  }

  dismissPushNudge() {
    this.pushNudgeDismissed.set(true);
    try { localStorage.setItem(STORAGE_KEYS.PUSH_NUDGE_DISMISSED, '1'); } catch { /* storage unavailable */ }
  }

  /** Which status card to show; see homeNextStep. */
  step = computed(() => homeNextStep({
    plants: this.plants(),
    plantsLoading: this.plantsLoading(),
    plantsError: this.plantsError(),
    reminders: this.allReminders(),
    dueCount: this.dueCount(),
    nudgeSnoozedUntil: this.userSettings.reminderNudgeSnoozedUntil(),
    caughtUpHiddenUntil: this.userSettings.caughtUpHiddenUntil(),
    now: new Date(this.now()),
  }));

  /** ✕ on the caught-up card: hide it until the reminder it names (a week when it names none). */
  hideCaughtUp() {
    const s = this.step();
    if (s.kind !== 'caughtUp') return;
    this.usage.track('home.hideCaughtUp');
    void this.userSettings.hideCaughtUp(s.next?.dueAt ?? dayjs().add(7, 'day').toDate());
  }

  /** The planting the "Set a watering reminder" card points at. */
  reminderPlant = computed(() => {
    const s = this.step();
    return s.kind === 'noReminders' ? s.plant : null;
  });

  /** "Next: water Tomatoes on Saturday." for the caught-up card. */
  nextLabel = computed(() => {
    this.localeKey();
    this.now(); // keeps the weekday right after midnight
    const s = this.step();
    if (s.kind !== 'caughtUp' || !s.next) return '';
    const keys = { water: 'home.nextWater', fertilize: 'home.nextFertilize', note: 'home.nextNote' } as const;
    const now = dayjs(this.now());
    if (dayjs(s.next.dueAt).isSame(now, 'day')) {
      const todayKeys = { water: 'home.nextWaterToday', fertilize: 'home.nextFertilizeToday', note: 'home.nextNoteToday' } as const;
      return this.transloco.translate(todayKeys[s.next.actionType], {
        name: s.next.plantName,
        time: dayjs(s.next.dueAt).format('HH:mm'),
      });
    }
    return this.transloco.translate(keys[s.next.actionType], {
      name: s.next.plantName,
      day: formatReminderDay(s.next.dueAt, this.transloco.getActiveLang()),
    });
  });

  // ── Lifecycle ─────────────────────────────────────────────────────────────────

  ngOnInit() {
    this.transloco.langChanges$.subscribe(l => this.localeKey.set(l));
    this.fetchWeatherAndMarkTime();
    this.weatherService.fetchForecast();
    this.plantActions.listAll(200).subscribe(list => this.streakDays.set(calculateStreak(list.map(a => a.createdAt))));
    this.loadReminders();
    this.jobService.load();
    void this.sowing.load();
    void this.issueService.load();
    this.weatherTimer = setInterval(() => {
      this.fetchWeatherAndMarkTime();
      this.weatherService.fetchForecast();
      this.jobService.load();
    }, 30 * 60 * 1000);
    // Tick once a minute so the "updated N min ago" + greeting recompute over time
    this.nowTimer = setInterval(() => this.now.set(Date.now()), 60_000);
    if (this.feedback.earlyAccess) void this.feedback.loadAskDue();
  }

  locating = signal(false);
  locationError = signal<'denied' | 'unavailable' | null>(null);

  async useMyLocation() {
    if (this.locating()) return;
    this.locating.set(true);
    this.locationError.set(null);
    try {
      const result = await this.weatherService.useDeviceLocation();
      if (result !== 'ok') this.locationError.set(result);
      else this.weatherFetchedAt.set(Date.now());
    } finally {
      this.locating.set(false);
    }
  }

  /** Trigger a weather fetch and stamp the time so the "Updated N min ago" label works. */
  private fetchWeatherAndMarkTime() {
    this.weatherService.fetchWeather();
    this.weatherFetchedAt.set(Date.now());
  }

  ngOnDestroy() {
    if (this.weatherTimer) clearInterval(this.weatherTimer);
    if (this.nowTimer) clearInterval(this.nowTimer);
    clearTimeout(this.undoTimer);
    clearTimeout(this.jobUndoTimer);
  }
}

function readFlag(key: string): boolean {
  try { return localStorage.getItem(key) === '1'; } catch { return false; }
}
