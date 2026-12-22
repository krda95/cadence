import { Component, input, output } from '@angular/core';

let nextId = 0;

/**
 * On/off switch. Controlled: it shows `checked` and asks for the change through `toggled`,
 * never flipping itself, so the parent can keep it off (e.g. when permission is denied).
 */
@Component({
  selector: 'app-switch',
  templateUrl: './switch.html',
  styleUrl: './switch.scss',
})
export class Switch {
  readonly label = input.required<string>();
  readonly description = input<string>();
  readonly checked = input(false);
  readonly disabled = input(false);
  /** Waiting for something (e.g. the permission prompt): not clickable, announced as busy. */
  readonly busy = input(false);

  readonly toggled = output<boolean>();

  private readonly id = `app-switch-${nextId++}`;
  readonly labelId = `${this.id}-label`;
  readonly descriptionId = `${this.id}-description`;

  toggle(): void {
    this.toggled.emit(!this.checked());
  }
}
