import { Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import dayjs from 'dayjs';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { PLANT_TYPE_OPTIONS, PlantService, PlantType } from '../../core/services/plant.service';
import { PlaceService } from '../../core/services/place.service';
import { ReminderService } from '../../core/services/reminder.service';
import { SowingService } from '../../core/services/sowing.service';
import { PushService, pushResultMessage, pushUnsupportedKey } from '../../core/services/push.service';
import { ToastService, reportFor } from '../../core/services/toast.service';
import { UsageService } from '../../core/services/usage.service';
import { PLANT_TYPE_STYLE } from '../../core/constants/plant-styles';
import { FIRST_REMINDER_TIME, REMINDER_CHOICES, ReminderChoice, displayName, reminderIntervalFor, sortCropsForPicker } from '../../core/utils/planting';
import { DEFAULT_SETUP_BEDS, MAX_SETUP_BEDS, SetupStep, bedIndexFor, countedSteps, setupSteps } from '../../core/utils/setup';
import type { GrowingSetup } from '../../core/utils/sowing';
import { pluralKey } from '../../core/utils/plural';
import { IconButtonComponent } from '../../shared/components/icon-button/icon-button.component';
import { FieldComponent } from '../../shared/components/field/field.component';
import { InputDirective } from '../../shared/components/field/input.directive';

/**
 * /setup: the guided first setup. Where you grow → how many beds → what you grow →
 * (which bed) → watering reminders → done. Nothing is saved until the last step, so
 * Back and Skip are safe. ?welcome=1 adds the welcome screen used straight after sign-up.
 */
@Component({
  selector: 'app-setup-page',
  imports: [RouterLink, FormsModule, TranslocoDirective, IconButtonComponent, FieldComponent, InputDirective],
  template: `
    <div class="gw-page !pb-8" *transloco="let t">
      @if (step() === 'welcome') {
        <div class="min-h-[70vh] flex flex-col items-center justify-center text-center px-2" data-testid="setup-welcome">
          <div class="text-page leading-none mb-4" aria-hidden="true">🌱</div>
          <h1 #heading tabindex="-1" class="font-h1 text-gw-text outline-none">{{ t('welcome.title') }}</h1>
          <p class="text-body text-gw-muted mt-3 max-w-sm">{{ t('setup.welcomeBody') }}</p>
          <button type="button" class="btn-primary mt-6 w-full max-w-xs" (click)="next()" data-testid="setup-start">{{ t('setup.welcomeStart') }}</button>
          <a routerLink="/plants/new" class="btn-secondary mt-3 w-full max-w-xs">{{ t('setup.welcomeSingle') }}</a>
          <a routerLink="/" (click)="skip()" class="mt-2 min-h-11 px-2 flex items-center text-body font-medium text-gw-green-dark">{{ t('setup.skip') }}</a>
        </div>
      } @else if (step() === 'done') {
        <div class="min-h-[60vh] flex flex-col items-center justify-center text-center px-2" data-testid="setup-done">
          <div class="w-16 h-16 rounded-full bg-gw-green-light flex items-center justify-center text-page mb-4" aria-hidden="true">✓</div>
          <h1 #heading tabindex="-1" class="font-h1 text-gw-text outline-none">{{ t(answers().growingSetup === 'outdoor' ? 'setup.doneTitleGarden' : 'setup.doneTitle') }}</h1>
          <ul class="mt-4 w-full max-w-sm text-left bg-white shadow-gw-sm rounded-2xl divide-y divide-gw-border">
            <li class="px-4 py-3 text-body text-gw-text">🏡 {{ answers().placeName }} · {{ t(pluralKey('setup.doneBeds', answers().bedCount), { n: answers().bedCount }) }}</li>
            @if (answers().crops.length > 0) {
              <li class="px-4 py-3 text-body text-gw-text">🌱 {{ t(pluralKey('setup.donePlantings', answers().crops.length), { n: answers().crops.length }) }}</li>
              <li class="px-4 py-3 text-body text-gw-text">💧
                @if (interval() !== null) { {{ t('setup.doneReminders', { every: t('addPlanting.reminder.' + reminder()).toLocaleLowerCase(), time: firstTime }) }} }
                @else { {{ t('setup.doneNoReminders') }} }
              </li>
            }
          </ul>
          @if (pushNote(); as note) {
            <p class="mt-4 max-w-sm text-small rounded-xl px-4 py-3" data-testid="setup-push-note"
               [class.bg-gw-green-light]="note.ok" [class.text-gw-green-dark]="note.ok"
               [class.bg-gw-amber-light]="!note.ok" [class.text-gw-amber-dark]="!note.ok">{{ t(note.key, note.params) }}</p>
          }
          <a routerLink="/" class="btn-primary mt-6 w-full max-w-xs" data-testid="setup-home">{{ t('setup.goHome') }}</a>
          <a routerLink="/calendar" [queryParams]="{ view: 'sow' }" class="btn-secondary mt-3 w-full max-w-xs">{{ t('sow.welcomeLink') }}</a>
        </div>
      } @else {
        <!-- Header: back, progress, skip -->
        <div class="flex items-center gap-2 mb-3 min-h-11">
          @if (canGoBack()) {
            <app-icon-button label="setup.back" class="-ml-2" (click)="back()">
              <span class="text-title leading-none" aria-hidden="true">‹</span>
            </app-icon-button>
          }
          <p class="text-caption text-gw-muted" data-testid="setup-progress">{{ t('setup.stepOf', { n: stepNumber(), total: stepTotal() }) }}</p>
          <a routerLink="/" (click)="skip()" class="ml-auto min-h-11 px-2 flex items-center text-body font-medium text-gw-green-dark">{{ t('setup.skip') }}</a>
        </div>
        <div class="h-1 rounded-full bg-gw-surface-muted mb-5 overflow-hidden" aria-hidden="true">
          <div class="h-full bg-gw-green-dark transition-all" [style.width.%]="(stepNumber() / stepTotal()) * 100"></div>
        </div>

        @switch (step()) {
          @case ('where') {
            <h1 #heading tabindex="-1" class="font-h1 text-gw-text outline-none">{{ t('setup.whereTitle') }}</h1>
            <p class="text-body text-gw-muted mt-2 mb-4">{{ t('setup.whereHint') }}</p>
            <div class="flex flex-col gap-2" role="radiogroup" [attr.aria-label]="t('setup.whereTitle')">
              @for (o of setupOptions; track o.value) {
                <button type="button" role="radio" [attr.aria-checked]="answers().growingSetup === o.value" (click)="chooseSetup(o.value)"
                        [attr.data-testid]="'setup-where-' + o.value"
                        class="min-h-14 w-full rounded-2xl border px-4 py-3 flex items-center gap-3 text-left transition-colors"
                        [class.border-gw-green-dark]="answers().growingSetup === o.value" [class.bg-gw-green-light]="answers().growingSetup === o.value"
                        [class.border-gw-border]="answers().growingSetup !== o.value" [class.bg-white]="answers().growingSetup !== o.value">
                  <span class="text-title leading-none" aria-hidden="true">{{ o.emoji }}</span>
                  <span class="flex-1 text-body text-gw-text font-medium">{{ t('sow.setup.' + o.value) }}</span>
                  @if (answers().growingSetup === o.value) { <span class="text-gw-green-dark text-body" aria-hidden="true">✓</span> }
                </button>
              }
            </div>
            <div class="mt-5">
              <app-field label="setup.nameLabel">
                <input gwInput id="setup-name" type="text" maxlength="40" autocomplete="off" data-testid="setup-name"
                       [ngModel]="answers().placeName" (ngModelChange)="setName($event)" />
              </app-field>
            </div>
          }
          @case ('beds') {
            <h1 #heading tabindex="-1" class="font-h1 text-gw-text outline-none">{{ t('setup.bedsTitle') }}</h1>
            <p class="text-body text-gw-muted mt-2 mb-4">{{ t('setup.bedsHint') }}</p>
            <div class="flex flex-wrap gap-2" role="radiogroup" [attr.aria-label]="t('setup.bedsTitle')">
              @for (n of bedChoices; track n) {
                <button type="button" role="radio" [attr.aria-checked]="answers().bedCount === n" (click)="setBeds(n)" [attr.data-testid]="'setup-beds-' + n"
                        class="min-h-14 min-w-14 rounded-2xl border text-title font-semibold tabular-nums transition-colors"
                        [class.border-gw-green-dark]="answers().bedCount === n" [class.bg-gw-green-light]="answers().bedCount === n" [class.text-gw-green-dark]="answers().bedCount === n"
                        [class.border-gw-border-strong]="answers().bedCount !== n" [class.bg-white]="answers().bedCount !== n" [class.text-gw-text]="answers().bedCount !== n">{{ n }}</button>
              }
            </div>
            <p class="text-small text-gw-muted mt-4">{{ bedNames().join(' · ') }}</p>
          }
          @case ('crops') {
            <h1 #heading tabindex="-1" class="font-h1 text-gw-text outline-none">{{ t('setup.cropsTitle') }}</h1>
            <p class="text-body text-gw-muted mt-2 mb-4">{{ t('setup.cropsHint') }}</p>
            <label for="setup-crop-search" class="sr-only">{{ t('addPlanting.searchPlaceholder') }}</label>
            <input gwInput id="setup-crop-search" type="search" autocomplete="off" [placeholder]="t('addPlanting.searchPlaceholder')"
                   [ngModel]="query()" (ngModelChange)="query.set($event)" />
            <ul class="grid grid-cols-3 gap-2 mt-3">
              @for (type of crops(); track type) {
                <li>
                  <button type="button" (click)="toggleCrop(type)" [attr.aria-pressed]="isChosen(type)" [attr.data-testid]="'setup-crop-' + type"
                          class="relative w-full min-h-[76px] rounded-xl flex flex-col items-center justify-center gap-1 px-1 text-small transition-colors"
                          [class.bg-gw-green-light]="isChosen(type)" [class.ring-2]="isChosen(type)" [class.ring-gw-green-dark]="isChosen(type)"
                          [class.bg-white]="!isChosen(type)" [class.shadow-gw-sm]="!isChosen(type)">
                    @if (isChosen(type)) {
                      <span class="absolute top-1 right-1.5 text-caption font-bold text-gw-green-dark" aria-hidden="true">✓</span>
                    }
                    <span class="font-display-md leading-none" aria-hidden="true">{{ emoji(type) }}</span>
                    <span class="text-center leading-tight text-gw-text">{{ t('plantTypes.' + type) }}</span>
                  </button>
                </li>
              }
            </ul>
            @if (crops().length === 0) {
              <p class="text-small text-gw-muted mt-3" role="status">{{ t('addPlanting.noMatches') }}</p>
            }
            <p class="text-caption text-gw-muted mt-3">{{ t('setup.otherHint') }}</p>
          }
          @case ('place') {
            <h1 #heading tabindex="-1" class="font-h1 text-gw-text outline-none">{{ t('setup.placeTitle') }}</h1>
            <p class="text-body text-gw-muted mt-2 mb-4">{{ t('setup.placeHint') }}</p>
            <ul class="bg-white shadow-gw-sm rounded-2xl divide-y divide-gw-border">
              @for (type of answers().crops; track type) {
                <li class="flex items-center gap-3 px-4 py-2.5">
                  <span class="text-title leading-none" aria-hidden="true">{{ emoji(type) }}</span>
                  <label [for]="'setup-bed-' + type" class="flex-1 min-w-0 text-body text-gw-text truncate">{{ t('plantTypes.' + type) }}</label>
                  <select gwInput [id]="'setup-bed-' + type" class="!w-auto max-w-[50%]" [ngModel]="bedIndex(type)" (ngModelChange)="setBedOf(type, $event)">
                    @for (name of bedNames(); track $index) { <option [ngValue]="$index">{{ name }}</option> }
                  </select>
                </li>
              }
            </ul>
          }
          @case ('reminders') {
            <h1 #heading tabindex="-1" class="font-h1 text-gw-text outline-none">{{ t('setup.remindersTitle') }}</h1>
            <p class="text-body text-gw-muted mt-2 mb-4">{{ t('setup.remindersHint', { time: firstTime }) }}</p>
            <span id="setup-remind-label" class="block text-small font-medium text-gw-text mb-1.5">{{ t('addPlanting.remind') }}</span>
            <div class="flex flex-wrap gap-2" role="radiogroup" aria-labelledby="setup-remind-label">
              @for (choice of reminderChoices; track choice) {
                <button type="button" role="radio" [attr.aria-checked]="reminder() === choice" (click)="reminder.set(choice)" [attr.data-testid]="'setup-remind-' + choice"
                        class="min-h-11 px-4 rounded-full border text-body transition-colors"
                        [class.border-gw-green-dark]="reminder() === choice" [class.bg-gw-green-light]="reminder() === choice" [class.text-gw-green-dark]="reminder() === choice"
                        [class.border-gw-border-strong]="reminder() !== choice" [class.text-gw-text]="reminder() !== choice">{{ t('addPlanting.reminder.' + choice) }}</button>
              }
            </div>
            @if (reminder() !== 'off') {
              <p class="text-small text-gw-muted mt-4">{{ t('setup.pushAsk') }}</p>
            }
          }
        }

        <!-- Pinned above the bottom bar, so Next is always in reach (the crop list is long) -->
        <div class="sticky -bottom-7 lg:bottom-4 z-10 -mx-4 px-4 pt-3 pb-3 mt-4 bg-gw-parchment/95 backdrop-blur-sm">
          <button type="button" class="btn-primary w-full" [disabled]="saving() || !canContinue()" (click)="next()" data-testid="setup-next">
            {{ saving() ? t('setup.saving') : (isLastStep() ? t('setup.finish') : t('setup.next')) }}
          </button>
          @if (step() === 'crops') {
            <p class="text-caption text-gw-muted mt-2 text-center" aria-live="polite">{{ t(pluralKey('setup.selected', answers().crops.length), { n: answers().crops.length }) }}</p>
          }
        </div>
      }
    </div>
  `,
})
export class SetupPage {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private transloco = inject(TranslocoService);
  private plants = inject(PlantService);
  private places = inject(PlaceService);
  private reminders = inject(ReminderService);
  private sowing = inject(SowingService);
  private push = inject(PushService);
  private toast = inject(ToastService);
  private usage = inject(UsageService);
  readonly pluralKey = pluralKey;
  readonly firstTime = FIRST_REMINDER_TIME;
  readonly reminderChoices: ReminderChoice[] = REMINDER_CHOICES;
  readonly bedChoices = Array.from({ length: MAX_SETUP_BEDS }, (_, i) => i + 1);
  readonly setupOptions: { value: GrowingSetup; emoji: string }[] = [
    { value: 'unheated', emoji: '🌱' }, { value: 'heated', emoji: '🔥' }, { value: 'outdoor', emoji: '🌤️' },
  ];

  private heading = viewChild<ElementRef<HTMLElement>>('heading');
  private welcome = this.route.snapshot.queryParamMap.get('welcome') === '1';
  /** Typed by the user: then a change of "where" no longer replaces the name. */
  private nameEdited = false;

  answers = signal({
    growingSetup: 'unheated' as GrowingSetup,
    placeName: this.transloco.translate('places.defaultGreenhouse'),
    bedCount: DEFAULT_SETUP_BEDS,
    crops: [] as PlantType[],
    bedOf: {} as Partial<Record<PlantType, number>>,
  });
  reminder = signal<ReminderChoice>('every2');
  query = signal('');
  saving = signal(false);
  pushNote = signal<{ ok: boolean; key: string; params?: Record<string, unknown> } | null>(null);

  steps = computed(() => setupSteps({ welcome: this.welcome, bedCount: this.answers().bedCount, cropCount: this.answers().crops.length }));
  private index = signal(0);
  step = computed<SetupStep>(() => this.steps()[Math.min(this.index(), this.steps().length - 1)]);
  /** Counted as if at least one crop will be chosen, so "Step n of m" doesn't jump when the first crop is tapped. */
  private plannedSteps = computed(() => countedSteps(setupSteps({ welcome: false, bedCount: this.answers().bedCount, cropCount: Math.max(1, this.answers().crops.length) })));
  stepNumber = computed(() => this.plannedSteps().indexOf(this.step()) + 1);
  stepTotal = computed(() => this.plannedSteps().length);
  isLastStep = computed(() => this.steps()[this.index() + 1] === 'done');
  canGoBack = computed(() => this.index() > 0 && this.steps()[this.index() - 1] !== 'welcome');
  canContinue = computed(() => this.step() !== 'where' || this.answers().placeName.trim().length > 0);
  interval = computed(() => reminderIntervalFor(this.reminder()));

  bedNames = computed(() => Array.from({ length: this.answers().bedCount }, (_, i) => this.transloco.translate('setup.bedName', { n: i + 1 })));
  crops = computed(() => sortCropsForPicker(PLANT_TYPE_OPTIONS, [], this.query(), type => [
    this.transloco.translate(`plantTypes.${type}`), this.transloco.translate(`cropPlural.${type}`),
  ]));

  constructor() {
    this.places.load();
    // Fetch the push key early so the permission prompt can open straight from the Finish tap.
    if (this.push.isSupported() && !this.push.enabled()) void this.push.prepare();
    // Move focus to each step's heading, so screen readers announce where the user is.
    effect(() => { this.step(); setTimeout(() => this.heading()?.nativeElement.focus()); });
    if (!this.welcome) this.usage.track('setup.started');
  }

  emoji(type: PlantType): string { return PLANT_TYPE_STYLE[type]?.emoji ?? '🌱'; }
  isChosen(type: PlantType): boolean { return this.answers().crops.includes(type); }
  bedIndex(type: PlantType): number { return bedIndexFor(this.answers(), type); }

  chooseSetup(value: GrowingSetup) {
    this.answers.update(a => ({
      ...a,
      growingSetup: value,
      placeName: this.nameEdited ? a.placeName : this.transloco.translate(value === 'outdoor' ? 'setup.defaultGarden' : 'places.defaultGreenhouse'),
    }));
  }
  setName(name: string) { this.nameEdited = true; this.answers.update(a => ({ ...a, placeName: name })); }
  setBeds(n: number) { this.answers.update(a => ({ ...a, bedCount: n })); }
  setBedOf(type: PlantType, i: number) { this.answers.update(a => ({ ...a, bedOf: { ...a.bedOf, [type]: Number(i) } })); }
  toggleCrop(type: PlantType) {
    this.answers.update(a => ({ ...a, crops: a.crops.includes(type) ? a.crops.filter(c => c !== type) : [...a.crops, type] }));
  }

  back() { if (this.canGoBack()) this.index.update(i => i - 1); }
  skip() { this.usage.track('setup.skipped'); }

  next() {
    if (this.saving() || !this.canContinue()) return;
    if (this.step() === 'welcome') this.usage.track('setup.started');
    if (this.isLastStep()) { void this.finish(); return; }
    this.index.update(i => i + 1);
    window.scrollTo?.({ top: 0 });
  }

  /** Saves everything in one go: growing setup, greenhouse, beds, plantings and reminders. */
  private async finish() {
    const a = this.answers();
    const interval = a.crops.length > 0 ? this.interval() : null;
    this.saving.set(true);
    // Ask for notifications inside the tap: browsers ignore a request made after the network calls below.
    const pushAsked = interval !== null && this.push.isSupported() && !this.push.enabled();
    const pushResult = pushAsked ? this.push.subscribe() : Promise.resolve(this.push.enabled() ? 'granted' as const : null);
    try {
      await this.sowing.setGrowingSetup(a.growingSetup);
      const greenhouse = await firstValueFrom(this.places.addGreenhouse(a.placeName.trim()));
      const beds = [];
      for (const name of this.bedNames()) {
        beds.push(await firstValueFrom(this.places.addBed(name, greenhouse.id, a.placeName.trim())));
      }
      const today = dayjs().startOf('day').toDate();
      for (const type of a.crops) {
        const plant = await firstValueFrom(this.plants.add({
          name: displayName(this.plants.pluralLabel(type, null), ''),
          type, cropName: null, variety: '', startedFrom: null, plantedDate: today, count: 1, care: null,
        }, beds[bedIndexFor(a, type)]?.id ?? null));
        if (interval !== null) await firstValueFrom(this.reminders.set(plant.id, 'water', interval, true, FIRST_REMINDER_TIME));
      }
    } catch (err) {
      console.error('Guided setup failed:', err);
      this.saving.set(false);
      this.toast.error('setup.failed', undefined, reportFor('guidedSetup', err));
      return;
    }
    if (interval !== null) {
      const result = await Promise.race([pushResult, new Promise<null>(r => setTimeout(() => r(null), 8000))]);
      this.pushNote.set(
        result === 'granted' ? { ok: true, key: 'setup.pushOn' }
        : !this.push.isSupported() ? { ok: false, key: pushUnsupportedKey() }
        : { ok: false, key: (result && pushResultMessage(result)) || 'setup.pushLater' },
      );
    }
    this.usage.track('setup.finished');
    this.saving.set(false);
    this.index.set(this.steps().indexOf('done'));
    window.scrollTo?.({ top: 0 });
  }
}
