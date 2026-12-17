import { DatePipe } from '@angular/common';
import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { LucideSparkles } from '@lucide/angular';

import { Button } from '@shared/ui/button/button';
import { Modal } from '@shared/ui/modal/modal';
import { WhatsNewService } from '../whats-new.service';

@Component({
  selector: 'app-whats-new-dialog',
  imports: [Button, DatePipe, LucideSparkles, Modal],
  templateUrl: './whats-new-dialog.html',
  styleUrl: './whats-new-dialog.scss',
})
export class WhatsNewDialog {
  private readonly whatsNew = inject(WhatsNewService);
  private readonly router = inject(Router);

  readonly release = this.whatsNew.latest;

  gotIt(): void {
    this.whatsNew.acknowledge(this.release.id);
  }

  viewAll(): void {
    this.gotIt();
    this.router.navigate(['/settings'], { fragment: 'settings-whats-new' });
  }

  /** Esc, × and the backdrop close the native dialog; closing it counts as seen. */
  onClosed(): void {
    if (this.whatsNew.isDialogOpen()) {
      this.gotIt();
    }
  }
}
