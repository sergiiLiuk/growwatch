import { Routes } from '@angular/router';
import { ShellComponent } from './shared/components/shell/shell.component';
import { authGuard } from './core/guards/auth.guard';
import { superuserGuard } from './core/guards/superuser.guard';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./features/auth/login.component').then(m => m.LoginComponent),
  },
  {
    path: 'register',
    loadComponent: () => import('./features/auth/register.component').then(m => m.RegisterComponent),
  },
  {
    path: 'forgot-password',
    loadComponent: () => import('./features/auth/forgot-password.component').then(m => m.ForgotPasswordComponent),
  },
  {
    path: 'reset-password',
    loadComponent: () => import('./features/auth/reset-password.component').then(m => m.ResetPasswordComponent),
  },
  {
    path: 'verify-email',
    loadComponent: () => import('./features/auth/verify-email.component').then(m => m.VerifyEmailComponent),
  },
  {
    path: 'privacy',
    loadComponent: () => import('./features/legal/privacy.component').then(m => m.PrivacyComponent),
  },
  {
    path: 'terms',
    loadComponent: () => import('./features/legal/terms.component').then(m => m.TermsComponent),
  },
  {
    path: 'delete-account',
    loadComponent: () => import('./features/legal/delete-account.component').then(m => m.DeleteAccountComponent),
  },
  {
    path: '',
    component: ShellComponent,
    canActivate: [authGuard],
    children: [
      {
        path: '',
        loadComponent: () => import('./features/home/home.component').then(m => m.HomeComponent),
      },
      {
        path: 'plants',
        loadComponent: () => import('./features/plants/plants.component').then(m => m.PlantsComponent),
      },
      {
        path: 'calendar',
        loadComponent: () => import('./features/calendar/calendar.component').then(m => m.CalendarComponent),
      },
      {
        path: 'history',
        loadComponent: () => import('./features/history/history.component').then(m => m.HistoryComponent),
      },
      {
        path: 'plants/places',
        loadComponent: () => import('./features/plants/places/places.page').then(m => m.PlacesPage),
      },
      {
        path: 'setup',
        loadComponent: () => import('./features/setup/setup.page').then(m => m.SetupPage),
      },
      {
        path: 'plants/new',
        loadComponent: () => import('./features/plants/add-planting/add-planting.page').then(m => m.AddPlantingPage),
      },
      {
        path: 'plants/:id',
        loadComponent: () => import('./features/plants/plant-detail.component').then(m => m.PlantDetailComponent),
      },
      {
        path: 'forecast',
        loadComponent: () => import('./features/forecast/forecast.component').then(m => m.ForecastComponent),
      },
      {
        path: 'settings',
        loadComponent: () => import('./features/settings/settings.component').then(m => m.SettingsComponent),
      },
      {
        path: 'settings/account',
        loadComponent: () => import('./features/settings/pages/account.page').then(m => m.SettingsAccountPage),
      },
      {
        path: 'settings/language',
        loadComponent: () => import('./features/settings/pages/language.page').then(m => m.SettingsLanguagePage),
      },
      {
        path: 'settings/location',
        loadComponent: () => import('./features/settings/pages/location.page').then(m => m.SettingsLocationPage),
      },
      {
        path: 'settings/thresholds',
        loadComponent: () => import('./features/settings/pages/thresholds.page').then(m => m.SettingsThresholdsPage),
      },
      {
        path: 'settings/smart-tips',
        loadComponent: () => import('./features/settings/pages/smart-tips.page').then(m => m.SettingsSmartTipsPage),
      },
      {
        path: 'settings/pro',
        loadComponent: () => import('./features/settings/pages/pro.page').then(m => m.SettingsProPage),
      },
      {
        path: 'settings/help',
        loadComponent: () => import('./features/settings/pages/help.page').then(m => m.SettingsHelpPage),
      },
      {
        path: 'settings/about',
        loadComponent: () => import('./features/settings/pages/about.page').then(m => m.SettingsAboutPage),
      },
      {
        path: 'admin',
        canActivate: [superuserGuard],
        loadComponent: () => import('./features/admin/admin.component').then(m => m.AdminComponent),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
