import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

import { LegalLayout } from '../legal-layout/legal-layout';

@Component({
  selector: 'app-terms',
  imports: [LegalLayout, RouterLink],
  templateUrl: './terms.html',
})
export class Terms {}
