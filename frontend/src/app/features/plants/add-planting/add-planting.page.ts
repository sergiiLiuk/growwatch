import { Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { Location } from '@angular/common';
import {
  ActivatedRoute, NavigationCancel, NavigationEnd, NavigationError, NavigationSkipped, Router, RouterLink,
} from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, firstValueFrom } from 'rxjs';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import dayjs from 'dayjs';
import { Plant, PlantService, PlantType } from '../../../core/services/plant.service';
import { ReminderService } from '../../../core/services/reminder.service';
import { PushService } from '../../../core/services/push.service';
import { ToastService, reportFor } from '../../../core/services/toast.service';
import { errorKey } from '../../../core/utils/error-key';
import { UsageService } from '../../../core/services/usage.service';
import { environment } from '../../../../environments/environment';
import { PLANT_TYPE_STYLE } from '../../../core/constants/plant-styles';
import { PlaceService } from '../../../core/services/place.service';
import { lastUsedBed } from '../places/places';
import {
  ChosenCrop, FIRST_REMINDER_TIME, PlantingForm, defaultPlantingForm, displayName, formatReminderDay, previousVarieties, reminderIntervalFor,
} from '../../../core/utils/planting';
import { hasInAppHistory } from '../../../core/utils/navigation';
import { IconButtonComponent } from '../../../shared/components/icon-button/icon-button.component';
import { CropPickerComponent } from './crop-picker.component';
import { PlantingDetailsComponent } from './planting-details.component';

/**
 * /plants/new: step 1 picks a crop, step 2 (?step=2) holds the details.
 * ?welcome=1 is used straight after sign-up.
 */
@Component({
  selector: 'app-add-planting-page',
  imports: [RouterLink, TranslocoDirective, IconButtonComponent, CropPickerComponent, PlantingDetailsComponent],
  template: `
    <div class="gw-page !pb-8" *transloco="let t">
      @if (showIntro()) {
        <!-- First screen after sign-up: who we are, then straight to the first plant. -->
        <div class="min-h-[70vh] flex flex-col items-center justify-center text-center px-2">
          <div class="text-page leading-none mb-4" aria-hidden="true">🌱</div>
          <h1 #introHeading tabindex="-1" class="font-h1 text-gw-text outline-none">{{ t('welcome.title') }}</h1>
          <p class="text-body text-gw-muted mt-3 max-w-sm">{{ t('welcome.body') }}</p>
          @if (earlyAccess) {
            <p class="text-small text-gw-muted mt-3 max-w-sm">{{ t('welcome.earlyAccess') }}</p>
          }
          <button type="button" class="btn-primary mt-6 w-full max-w-xs" (click)="startFirstPlant()">{{ t('welcome.start') }}</button>
          <a routerLink="/calendar" [queryParams]="{ view: 'sow' }" class="btn-secondary mt-3 w-full max-w-xs" data-testid="welcome-sow">{{ t('sow.welcomeLink') }}</a>
          <a routerLink="/" class="mt-2 min-h-11 px-2 flex items-center text-body font-medium text-gw-green-dark">{{ t('addPlanting.skip') }}</a>
        </div>
      } @else if (!leaving()) {
        <!-- Hidden while the page steps out of history after saving. -->
        <div class="flex items-center gap-2 mb-3 min-h-11">
          @if (step() === 'details' || !welcome()) {
            <app-icon-button label="addPlanting.back" class="-ml-2" (click)="back()">
              <span class="text-title leading-none" aria-hidden="true">‹</span>
            </app-icon-button>
          }
          <p class="text-caption text-gw-muted">{{ t('addPlanting.stepOf', { n: step() === 'crop' ? 1 : 2 }) }}</p>
          @if (welcome() && step() === 'crop') {
            <a routerLink="/" class="ml-auto min-h-11 px-2 flex items-center text-body font-medium text-gw-green-dark">
              {{ t('addPlanting.skip') }}
            </a>
          }
        </div>

        <div aria-live="polite">
          @if (step() === 'crop') {
            <h1 #heading tabindex="-1" class="font-h1 text-gw-text mb-4 outline-none">
              {{ welcome() ? t('addPlanting.welcomeTitle') : t('addPlanting.title') }}
            </h1>
          } @else {
            <h1 #heading tabindex="-1" class="font-h1 text-gw-text mb-4 outline-none">
              <span aria-hidden="true">{{ emoji() }}</span> {{ cropPlural() }}
            </h1>
          }
        </div>
        @if (step() === 'crop') {
          <app-crop-picker [planted]="planted()" (picked)="choose($event)" />
        } @else {
          <app-planting-details [(form)]="form" [buttonCrop]="buttonCrop()" [saving]="saving()" [varieties]="varieties()" [beds]="places.beds()" [(bedId)]="bedId" [(newBed)]="newBed" (add)="save()" />
        }
      }
    </div>
  `,
})
export class AddPlantingPage {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private location = inject(Location);
  private plantService = inject(PlantService);
  private reminders = inject(ReminderService);
  private push = inject(PushService);
  private toast = inject(ToastService);
  protected readonly earlyAccess = environment.earlyAccess;
  private transloco = inject(TranslocoService);

  private params = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  private heading = viewChild<ElementRef<HTMLElement>>('heading');

  welcome = computed(() => this.params().get('welcome') === '1');
  /** The welcome screen shows first after sign-up, until "Add my first plant". */
  private introDone = signal(false);
  showIntro = computed(() => this.welcome() && this.step() === 'crop' && !this.introDone());
  private introHeading = viewChild<ElementRef<HTMLElement>>('introHeading');
  crop = signal<ChosenCrop | null>(null);
  step = computed<'crop' | 'details'>(() => (this.params().get('step') === '2' && this.crop() ? 'details' : 'crop'));
  form = signal<PlantingForm>(defaultPlantingForm());
  saving = signal(false);
  /** True after a save, while the page takes its own entries off the history stack. */
  leaving = signal(false);

  planted = computed(() => [...this.plantService.plants(), ...this.plantService.archivedPlants()]);
  readonly places = inject(PlaceService);
  private usage = inject(UsageService);
  /** Where the new planting goes; starts at the bed used last. */
  bedId = signal<string | null>(null);
  /** A bed name typed in "Bed (optional)" or "+ New bed…"; made on Add. */
  newBed = signal('');
  private bedChosen = false;

  varieties = computed(() => {
    const c = this.crop();
    return c ? previousVarieties(this.planted(), c) : [];
  });
  cropPlural = computed(() => {
    const c = this.crop();
    return c ? this.plantService.pluralLabel(c.type, c.cropName) : '';
  });
  emoji = computed(() => {
    const c = this.crop();
    return c ? PLANT_TYPE_STYLE[c.type]?.emoji ?? '🌱' : '';
  });
  /** "tomatoes" for listed crops; a typed name is used as typed. */
  buttonCrop = computed(() => {
    const c = this.crop();
    if (!c) return '';
    return c.type === 'OTHER' ? this.cropPlural() : this.cropPlural().toLocaleLowerCase(this.transloco.getActiveLang());
  });

  /** True when this page was reached from inside the app, so Back can go back. */
  private cameFromApp = hasInAppHistory(this.location);

  constructor() {
    // Fetch the push key now so the permission prompt can open straight from the Add tap.
    if (this.push.isSupported() && !this.push.enabled()) void this.push.prepare();
    // Step 2 without a crop (e.g. after a refresh): show step 1 and drop ?step from the URL.
    if (this.route.snapshot.queryParamMap.get('step') === '2') {
      this.router.navigate([], { relativeTo: this.route, queryParams: { step: null }, queryParamsHandling: 'merge', replaceUrl: true });
    }
    this.places.load();
    // From Sow & plant: ?crop=TOMATO&from=seed opens step 2 with the crop and how it starts filled in.
    const preCrop = this.route.snapshot.queryParamMap.get('crop');
    if (preCrop && preCrop !== 'OTHER' && preCrop in PLANT_TYPE_STYLE) {
      this.choose({ type: preCrop as PlantType, cropName: null });
      const from = this.route.snapshot.queryParamMap.get('from');
      if (from === 'seed' || from === 'seedling') this.form.update(f => ({ ...f, startedFrom: from }));
    }
    // Pre-select the bed used last, once the beds and plantings have loaded.
    effect(() => {
      const beds = this.places.beds();
      if (this.bedChosen || beds.length === 0) return;
      this.bedChosen = true;
      this.bedId.set(lastUsedBed(this.planted(), new Set(beds.map(b => b.id))));
    });
    // Move focus to the new heading when the step changes, so screen readers announce it.
    effect(() => {
      this.step();
      this.showIntro();
      setTimeout(() => (this.showIntro() ? this.introHeading() : this.heading())?.nativeElement.focus());
    });
  }

  /** "Add my first plant" on the welcome screen: show the crop picker. */
  startFirstPlant() {
    this.introDone.set(true);
  }

  choose(crop: ChosenCrop) {
    const prev = this.crop();
    if (!prev || prev.type !== crop.type || prev.cropName !== crop.cropName) {
      this.form.update(f => ({ ...f, variety: '' }));
    }
    this.crop.set(crop);
    this.router.navigate([], { relativeTo: this.route, queryParams: { step: 2 }, queryParamsHandling: 'merge' });
  }

  back() {
    if (this.step() === 'details') {
      this.location.back();
    } else if (this.cameFromApp) {
      this.location.back();
    } else {
      this.router.navigate(['/plants']);
    }
  }

  async save() {
    const crop = this.crop();
    const f = this.form();
    if (!crop || this.saving() || !f.date) return;
    this.saving.set(true);

    const interval = reminderIntervalFor(f.reminder);
    // Start the permission request now, inside the tap: browsers may ignore a
    // request made after the network calls below.
    const pushReady: Promise<boolean> =
      interval !== null && this.push.isSupported() && !this.push.enabled()
        ? this.push.subscribe().then(result => result === 'granted')
        : Promise.resolve(this.push.enabled());

    const cropLabel = this.cropPlural();
    let bedId = this.bedId();
    const bedName = this.newBed().trim();
    if (bedName) {
      // A name that matches an existing bed uses that bed; otherwise the bed is made now.
      const existing = this.places.beds().find(b => b.name.toLocaleLowerCase() === bedName.toLocaleLowerCase());
      try {
        if (!existing) this.usage.track('addPlanting.newBed');
        bedId = existing?.id
          ?? (await firstValueFrom(this.places.addBed(bedName, null, this.transloco.translate('places.defaultGreenhouse')))).id;
      } catch (err) {
        console.error('Failed to add bed:', err);
        this.saving.set(false);
        this.toast.error(errorKey(err, 'common.saveFailed'), undefined, reportFor('addBed', err));
        return;
      }
    }
    let plant: Plant;
    try {
      plant = await firstValueFrom(this.plantService.add({
        name: displayName(cropLabel, f.variety),
        type: crop.type,
        cropName: crop.cropName,
        variety: f.variety,
        startedFrom: f.startedFrom,
        plantedDate: dayjs(f.date).toDate(),
        count: f.count,
        care: null,
      }, bedId));
    } catch (err) {
      console.error('Failed to add planting:', err);
      this.saving.set(false);
      this.toast.error('common.saveFailed', undefined, reportFor('addPlanting', err));
      return;
    }

    this.usage.track('addPlanting.saved');
    const params = { crop: cropLabel };
    if (interval === null) {
      this.toast.success('addPlanting.added', params);
    } else {
      try {
        const reminder = await firstValueFrom(this.reminders.set(plant.id, 'water', interval, true, FIRST_REMINDER_TIME));
        const pushOn = await Promise.race([pushReady, new Promise<boolean>(r => setTimeout(() => r(false), 8000))]);
        if (pushOn) {
          const lang = this.transloco.getActiveLang();
          const when = `${formatReminderDay(reminder.nextDueAt, lang)} ${dayjs(reminder.nextDueAt).format('HH:mm')}`;
          this.toast.success('addPlanting.addedNext', { ...params, when });
        } else {
          this.toast.success('addPlanting.addedInApp', params);
        }
      } catch (err) {
        console.error('Failed to set the first reminder:', err);
        this.toast.error('addPlanting.reminderFailed', params, reportFor('setReminder', err));
      }
    }
    await this.leaveTo(plant.id);
  }

  /**
   * Opens the new planting so that Back returns to where the add flow
   * started (Home, Plants, …), not to the crop picker. The page's own
   * entries are /plants/new and, on top, ?step=2: step back over ?step=2,
   * wait for that navigation, then replace /plants/new with the planting.
   */
  private async leaveTo(plantId: string) {
    this.leaving.set(true);
    if (this.route.snapshot.queryParamMap.get('step') === '2') {
      const settled = firstValueFrom(this.router.events.pipe(filter(e =>
        e instanceof NavigationEnd || e instanceof NavigationCancel
        || e instanceof NavigationError || e instanceof NavigationSkipped)));
      this.location.historyGo(-1);
      // Never wait forever, e.g. if the browser ignores the history step.
      await Promise.race([settled, new Promise(resolve => setTimeout(resolve, 1000))]);
    }
    try {
      if (await this.router.navigate(['/plants', plantId], { replaceUrl: true })) return;
    } catch { /* fall through to the fallback */ }
    this.leaving.set(false);
    await this.router.navigateByUrl('/plants/' + plantId);
  }
}
