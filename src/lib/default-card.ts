import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  linkedSignal,
  viewChild,
} from '@angular/core';

import { initialsOf } from './initials';
import { OrgChartCardData, OrgChartNode } from './model';

/** The card shown when no custom template is given. */
@Component({
  selector: 'ngx-org-default-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="avatar" aria-hidden="true" [attr.data-initials]="image() ? null : initials()">
      @if (image(); as src) {
        <!-- An export shows the initials when it is not allowed to read the image. -->
        <img
          #img
          [src]="src"
          alt=""
          [attr.data-fallback]="initials()"
          (error)="image.set(undefined)"
        />
      }
    </span>
    <span class="text">
      <!-- The space keeps name and title apart when they are read out. -->
      <span class="name">{{ name() }}</span>&ngsp;
      @if (data().title; as title) {
        <span class="title">{{ title }}</span>
      }
    </span>
  `,
  styleUrl: './default-card.css',
})
export class DefaultCard {
  readonly node = input.required<OrgChartNode<unknown>>();

  // Data can be of any type. Whatever the default card does not recognise is left out.
  protected readonly data = computed(() => (this.node().data ?? {}) as OrgChartCardData);
  protected readonly name = computed(() => this.data().name || this.node().id);
  protected readonly initials = computed(() => initialsOf(this.name()));
  protected readonly image = linkedSignal(() => this.data().image);
  private readonly img = viewChild<ElementRef<HTMLImageElement>>('img');

  constructor() {
    // An image from server-rendered HTML can fail before Angular listens for its error.
    afterNextRender(() => {
      const img = this.img()?.nativeElement;
      const src = this.image();
      if (img?.complete) {
        img.decode?.().catch(() => {
          if (this.image() === src) {
            this.image.set(undefined);
          }
        });
      }
    });
  }
}
