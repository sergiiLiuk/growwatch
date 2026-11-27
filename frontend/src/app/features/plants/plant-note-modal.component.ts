import { DialogComponent } from '../../shared/components/dialog/dialog.component';
import { Component, EventEmitter, Input, Output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';

@Component({
  selector: 'app-plant-note-modal',
  imports: [DialogComponent, FormsModule, TranslocoDirective],
  template: `
    <ng-container *transloco="let t">
      <app-dialog [open]="open" variant="sheet" [title]="t('plantDetail.note.title')" (closed)="cancel()">
        <textarea autofocus [(ngModel)]="text" rows="4"
                  [attr.aria-label]="t('plantDetail.note.title')"
                  [placeholder]="t('plantDetail.note.placeholder')"
                  class="w-full text-[14px] text-gray-800 shadow-gw-sm rounded-lg p-3 outline-none focus:border-gw-green resize-none"></textarea>
        <div dialog-actions class="flex gap-3">
          <button type="button" (click)="cancel()" class="btn-secondary flex-1">{{ t('plantDetail.note.cancel') }}</button>
          <button type="button" (click)="save()" [disabled]="!text.trim()" class="btn-primary flex-1">{{ t('plantDetail.note.save') }}</button>
        </div>
      </app-dialog>
    </ng-container>
  `,
})
export class PlantNoteModalComponent {
  @Input() open = false;
  @Output() saved = new EventEmitter<string>();
  @Output() cancelled = new EventEmitter<void>();
  text = '';

  save() {
    const txt = this.text.trim();
    if (!txt) return;
    this.saved.emit(txt);
    this.text = '';
  }

  cancel() {
    this.text = '';
    this.cancelled.emit();
  }
}
