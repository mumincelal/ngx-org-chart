import { Directive, ElementRef, inject, input } from '@angular/core';

/** Ties a rendered node to its id, so the chart can measure and focus it. */
@Directive({ selector: '[ngxOrgNodeHost]' })
export class NodeHost {
  readonly id = input.required<string>({ alias: 'ngxOrgNodeHost' });
  readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
}
