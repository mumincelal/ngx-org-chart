# ngx-org-chart

[![npm version](https://img.shields.io/npm/v/ngx-org-chart)](https://www.npmjs.com/package/ngx-org-chart)
[![npm downloads](https://img.shields.io/npm/dm/ngx-org-chart)](https://www.npmjs.com/package/ngx-org-chart)
[![CI](https://github.com/mumincelal/ngx-org-chart/actions/workflows/ci.yml/badge.svg)](https://github.com/mumincelal/ngx-org-chart/actions/workflows/ci.yml)
[![license](https://img.shields.io/npm/l/ngx-org-chart)](https://github.com/mumincelal/ngx-org-chart/blob/main/LICENSE)

Accessible organization charts for Angular. Draws people, teams, departments or any other hierarchy, with no dependencies besides Angular.

![Vertical chart with arrow connectors, in the light theme](https://raw.githubusercontent.com/mumincelal/ngx-org-chart/main/images/vertical-light.png)

> **Version 2 is in beta.** It is a rewrite for current Angular versions. Coming from version 1? See [Migrating from version 1](#migrating-from-version-1).

## Features

- **Vertical and horizontal** charts, with one or several roots
- **Cards of any size**, laid out without overlaps
- **Your own card template**, with typed data
- **Collapse and expand** branches
- **Editing**: add, update, remove and move nodes, by dragging or with the keyboard
- **Children on demand**, loaded when a node is expanded
- **Zoom, pan and fit to screen**, with mouse, trackpad, touch or buttons
- **Minimap** that shows which part is in view
- **Export** to PNG, SVG and PDF
- **Search**, and jump to any node
- **Single or multiple selection**
- **Connector styles**: elbow, curved or straight, with optional arrows or dots
- **Light and dark themes**, customizable with CSS custom properties
- **Keyboard and screen reader support**
- **Right-to-left** layouts
- **Server-side rendering** and hydration
- **Signals, `OnPush` and zoneless** ready

## Compatibility

| ngx-org-chart | Angular   |
| ------------- | --------- |
| 2.x (beta)    | 21 and 22 |
| 1.x           | 8         |

## Installation

```sh
npm install ngx-org-chart@next
```

There are no styles to import and no providers to register.

## Quick start

```ts
import { Component } from '@angular/core';
import { NgxOrgChart, OrgChartNode } from 'ngx-org-chart';

@Component({
  selector: 'app-team',
  imports: [NgxOrgChart],
  template: `<ngx-org-chart [nodes]="nodes" (nodeClick)="open($event)" />`,
})
export class Team {
  readonly nodes: OrgChartNode[] = [
    {
      id: 'mira',
      data: { name: 'Mira Okafor', title: 'Chief Executive Officer', image: 'mira.jpg' },
      children: [
        { id: 'jonas', data: { name: 'Jonas Lindqvist', title: 'Chief Technology Officer' } },
        { id: 'priya', data: { name: 'Priya Raman', title: 'Chief Financial Officer' } },
      ],
    },
  ];

  open(node: OrgChartNode): void {
    console.log(node.data.name);
  }
}
```

The chart scrolls when it is larger than its element, so give it a height if it should not grow with its content:

```css
ngx-org-chart {
  height: 600px;
}
```

## Data

Each node needs an `id` that is unique across the chart. `data` can be anything. The default card shows its `name`, `title` and `image`, and falls back to initials when there is no image.

```ts
interface OrgChartNode<T = OrgChartCardData> {
  id: string;
  data: T;
  children?: readonly OrgChartNode<T>[];
  hasChildren?: boolean; // see "Loading children on demand"
}
```

The chart never changes your nodes. Pass a new array to update it, or let the chart make one for you, see [Editing](#editing).

### Flat rows

`toOrgChartNodes` turns rows with a parent id, as databases usually return them, into nested nodes:

```ts
import { toOrgChartNodes } from 'ngx-org-chart';

const nodes = toOrgChartNodes([
  { id: 1, parentId: null, name: 'Mira Okafor' },
  { id: 2, parentId: 1, name: 'Jonas Lindqvist' },
]);
```

Use the options when your columns have other names:

```ts
const nodes = toOrgChartNodes(employees, {
  id: (row) => row.employeeId,
  parentId: (row) => row.managerId,
  data: (row) => ({ name: row.fullName, title: row.position }),
});
```

A row whose parent is not in the list becomes a root, with a warning in development. Duplicate ids and cycles throw an error that names the id.

## Custom cards

Add an `ng-template` with `ngxOrgChartCard` to replace the default card. Import `NgxOrgChartCard` next to `NgxOrgChart`.

```html
<ngx-org-chart [nodes]="nodes">
  <ng-template [ngxOrgChartCard]="nodes" let-node let-selected="selected">
    <div class="card" [class.active]="selected">
      <strong>{{ node.data.name }}</strong>
      <button type="button" (click)="email(node)">Email</button>
    </div>
  </ng-template>
</ngx-org-chart>
```

Passing the nodes to `ngxOrgChartCard` is optional. It lets the compiler check the type of `node.data`.

| Template variable | Type                     | Description                                      |
| ----------------- | ------------------------ | ------------------------------------------------ |
| `let-node`        | `OrgChartNode<T>`        | The node                                         |
| `level`           | `number`                 | Depth in the chart, 0 at root                    |
| `selected`        | `boolean`                | Whether the node is selected                     |
| `collapsed`       | `boolean`                | Whether children are hidden                      |
| `toggle`          | `() => void`             | Collapses or expands the node                    |
| `add`             | `(node, index?) => void` | Adds a node below this one                       |
| `update`          | `(data) => void`         | Replaces the data of this node                   |
| `remove`          | `() => void`             | Removes the node and everything below it         |
| `move`            | `() => void`             | Lets the reader choose a new parent for the node |

## Editing

Bind the nodes both ways, and the chart's editing methods work on them:

```html
<ngx-org-chart #chart [(nodes)]="nodes" />
<button type="button" (click)="chart.addNode({ id: 'new', data: { name: 'New' } }, 'mira')">
  Add
</button>
```

The chart brings no forms, because only you know what is in your data. Its actions are also available in [card templates](#custom-cards):

```html
<ng-template [ngxOrgChartCard]="nodes()" let-node let-remove="remove">
  {{ node.data.name }}
  <button type="button" (click)="remove()">Remove</button>
</ng-template>
```

### Moving nodes

Add `movable` to let people move nodes, together with everything below them:

```html
<ngx-org-chart [(nodes)]="nodes" movable [canDrop]="canDrop" (nodeMove)="save($event)" />
```

- **Mouse**: drag a card onto another to put it inside, or between two cards to reorder them.
- **Touch**: the same after a long press.
- **Keyboard**: press <kbd>M</kbd>, go to the new parent and press <kbd>Enter</kbd>. <kbd>Shift</kbd> and an arrow key reorder siblings.
- **Without dragging**: call `move()` from a button in the card, then click the new parent.

A node can never be moved below itself. Use `canDrop` for your own rules:

```ts
readonly canDrop = ({ node, parent }: OrgChartMove) => parent?.id !== 'board';
```

Dragging does not turn a node into a root, which would be easy to do by accident. Call `moveNode(id, null)` for that.

### Saving, rejecting and undoing

Every change is a new array, and the chart shows it only once you pass it back. To check with a server first, bind one way:

```html
<ngx-org-chart [nodes]="nodes()" movable (nodeMove)="save($event)" />
```

```ts
async save(move: OrgChartMoveEvent): Promise<void> {
  if (await this.api.move(move.node.id, move.parent?.id ?? null, move.index)) {
    this.nodes.set(move.nodes);
  }
}
```

The old array stays intact, so undoing means keeping it and setting it again.

## Loading children on demand

Mark nodes whose children you left out with `hasChildren`, and pass a function that loads them. It may return a promise or an observable:

```html
<ngx-org-chart [(nodes)]="nodes" [loadChildren]="loadChildren" />
```

```ts
readonly nodes = signal<OrgChartNode[]>([
  { id: 'mira', data: { name: 'Mira Okafor' }, hasChildren: true },
]);
readonly loadChildren = (node: OrgChartNode) =>
  this.http.get<OrgChartNode[]>(`/api/people/${node.id}/reports`);
```

The function is called when the node is first expanded. If it fails, the error goes to Angular's `ErrorHandler` and the reader can try again. `expandAll()` and `search()` only cover nodes that are loaded.

## Zoom and pan

| Input                                                 | Action  |
| ----------------------------------------------------- | ------- |
| Wheel, or one finger                                  | Scrolls |
| <kbd>Ctrl</kbd> or <kbd>Cmd</kbd> and wheel, or pinch | Zooms   |
| Dragging the background with a mouse                  | Pans    |

The plain wheel scrolls so that a chart does not trap people who are scrolling down the page. For a chart that fills the screen, `wheelZoom` lets the wheel zoom by itself. Add `zoomControls` to show buttons, which people who cannot pinch or hold a key depend on:

```html
<ngx-org-chart [nodes]="nodes" zoomControls />
```

## Minimap

A big chart is easier to find your way in with an overview. It shows which part is in view, and clicking or dragging it goes elsewhere:

```ts
import { NgxOrgChart } from 'ngx-org-chart';
import { NgxOrgChartMinimap } from 'ngx-org-chart/minimap';
```

```html
<div class="frame">
  <ngx-org-chart #chart [nodes]="nodes" />
  <ngx-org-chart-minimap [chart]="chart" />
</div>
```

You decide where it goes and how big it is. To put it in a corner of the chart:

```css
.frame {
  position: relative;
}
ngx-org-chart-minimap {
  position: absolute;
  top: 1rem;
  inset-inline-end: 1rem;
}
```

It is hidden from assistive technology, because the chart can be operated in full without it.

## Export

Save the whole chart to a file, including what is scrolled out of view:

```ts
import { NgxOrgChart } from 'ngx-org-chart';
import { downloadOrgChart, exportOrgChart } from 'ngx-org-chart/export';

async save(chart: NgxOrgChart): Promise<void> {
  await downloadOrgChart(chart, 'team.pdf'); // or .png, .svg
}

async upload(chart: NgxOrgChart): Promise<void> {
  const file = await exportOrgChart(chart, 'png'); // a Blob
}
```

```html
<ngx-org-chart #chart [nodes]="nodes" />
<button type="button" (click)="save(chart)">Save as PDF</button>
```

Both take options as their last argument:

| Option       | Type     | Default                 | Description                                       |
| ------------ | -------- | ----------------------- | ------------------------------------------------- |
| `scale`      | `number` | `2`                     | Pixels in the picture for each pixel on screen    |
| `background` | `string` | background of your page | Any CSS color, or `'transparent'` for PNG and SVG |
| `padding`    | `number` | `24`                    | Space around the chart, in pixels                 |

The file shows the cards as they are on screen, with your own templates, styles and fonts. Collapsed nodes stay collapsed, so call `chart.expandAll()` first to include everything. Good to know:

- **Images from other sites** need to be [served with CORS headers](https://developer.mozilla.org/docs/Web/HTML/How_to/CORS_enabled_image). Browsers do not let a page read them otherwise, and the default card shows initials instead.
- **Very large charts** are scaled down in PNG and PDF, because browsers cannot draw pictures of more than about 16,000 pixels on a side. SVG has no such limit.
- **PDF** files have one page with a picture of the chart, so its text cannot be selected.
- **SVG** files are meant for browsers. Most drawing programs do not show the HTML inside them. Safari only shows them right at their original size.
- **A content security policy** has to allow `data:` in `img-src` and `font-src`.

## Search

The chart finds nodes and jumps to them. The search box is yours:

```html
<input type="search" #box (keydown.enter)="jumpTo(chart, box.value)" />
<ngx-org-chart #chart [nodes]="nodes" />
```

```ts
jumpTo(chart: NgxOrgChart, text: string): void {
  const [first] = chart.search(text);
  if (first) {
    chart.focusNode(first.id);
  }
}
```

Every word has to occur in the name or title. Case and accents do not matter, so `ines` finds "Inês". To search other data, pass your own function to `searchWith`:

```ts
readonly byEmail = (node: OrgChartNode<Employee>, text: string) => node.data.email.includes(text);
```

## API

### Inputs

| Input                | Type                                 | Default        | Description                                                             |
| -------------------- | ------------------------------------ | -------------- | ----------------------------------------------------------------------- |
| `nodes`              | `OrgChartNode<T>[]`                  | `[]`           | The roots of the chart, with nested children. Supports `[(nodes)]`      |
| `direction`          | `'vertical' \| 'horizontal'`         | `'vertical'`   | The way the chart grows from root to children                           |
| `collapsible`        | `boolean`                            | `true`         | Whether readers can collapse and expand nodes                           |
| `collapsedIds`       | `string[]`                           | `[]`           | Collapsed nodes. Supports `[(collapsedIds)]`                            |
| `selectionMode`      | `'none' \| 'single' \| 'multiple'`   | `'single'`     | How many nodes can be selected                                          |
| `selectedIds`        | `string[]`                           | `[]`           | Selected nodes. Supports `[(selectedIds)]`                              |
| `connectorShape`     | `'elbow' \| 'curve' \| 'straight'`   | `'elbow'`      | Shape of the lines between nodes                                        |
| `connectorMarker`    | `'none' \| 'arrow' \| 'dot'`         | `'none'`       | What is drawn where a line meets the child                              |
| `siblingGap`         | `number`                             | `24`           | Pixels between neighbouring cards                                       |
| `levelGap`           | `number`                             | `56`           | Pixels between one level and the next                                   |
| `zoom`               | `number`                             | `1`            | Zoom level, 1 is the original size. Supports `[(zoom)]`                 |
| `minZoom`, `maxZoom` | `number`                             | `0.1`, `2`     | Limits of the zoom level                                                |
| `wheelZoom`          | `boolean`                            | `false`        | Zooms with the wheel alone, without a modifier key                      |
| `zoomControls`       | `boolean`                            | `false`        | Shows buttons to zoom and to fit the chart to the screen                |
| `movable`            | `boolean`                            | `false`        | Lets people move nodes by dragging, or with the keyboard                |
| `canDrop`            | `(move: OrgChartMove<T>) => boolean` | allows all     | Blocks moves that make no sense for your data                           |
| `loadChildren`       | `(node) => Promise \| Observable`    | none           | Loads the children of nodes marked with `hasChildren`                   |
| `searchWith`         | `(node, text) => boolean`            | name and title | Decides what `search()` finds                                           |
| `cardSize`           | `{ width: number; height: number }`  | default card   | Expected card size, for [server-side rendering](#server-side-rendering) |
| `labels`             | `Partial<OrgChartLabels>`            | English        | Text for assistive technology, for translations                         |

### Outputs

| Output        | Type                   | Description                                                              |
| ------------- | ---------------------- | ------------------------------------------------------------------------ |
| `nodeClick`   | `OrgChartNode<T>`      | A card was clicked, or activated with <kbd>Enter</kbd>                   |
| `nodesChange` | `OrgChartNode<T>[]`    | All nodes with a change applied, for `[(nodes)]`                         |
| `nodeMove`    | `OrgChartMoveEvent<T>` | A node was moved. Has the node, its old and new place, and the new nodes |

### Methods

| Method                            | Description                                                                                |
| --------------------------------- | ------------------------------------------------------------------------------------------ |
| `addNode(node, parentId, index?)` | Adds a node below a parent, or as a root for `null`                                        |
| `updateNode(id, data)`            | Replaces the data of a node                                                                |
| `removeNode(id)`                  | Removes a node and everything below it                                                     |
| `moveNode(id, parentId, index?)`  | Moves a node, or makes it a root for `null`                                                |
| `startMove(id)`, `cancelMove()`   | Lets the reader choose a new parent for a node, or stops that                              |
| `search(text)`                    | Returns the nodes that match, in reading order                                             |
| `focusNode(id)`                   | Expands what hides a node, scrolls to it and focuses it. Returns `false` for an unknown id |
| `fit()`                           | Zooms out until the whole chart is visible                                                 |
| `zoomIn()`, `zoomOut()`           | Changes the zoom level by one step                                                         |
| `centerOn({ x, y })`              | Scrolls a point of the `layout` to the middle                                              |
| `expandAll()`                     | Expands every node                                                                         |
| `collapseAll()`                   | Collapses every node, leaving only the roots                                               |

### Properties

For building your own additions, as the minimap does:

| Property      | Type                           | Description                                                                   |
| ------------- | ------------------------------ | ----------------------------------------------------------------------------- |
| `layout`      | `Signal<OrgChartLayout>`       | Size of the chart, and the place of every card on show, at original size      |
| `visibleArea` | `Signal<OrgChartRect \| null>` | The part of the layout that is in view. `null` on the server or without nodes |
| `element`     | `HTMLElement`                  | The element of the chart                                                      |

## Theming

Set any of these custom properties on the chart or on an element around it:

```css
ngx-org-chart {
  --ngx-org-accent-color: rebeccapurple;
  --ngx-org-connector-width: 2px;
  --ngx-org-connector-dash: 6 4;
}
```

| Property                                              | Styles                     |
| ----------------------------------------------------- | -------------------------- |
| `--ngx-org-accent-color`                              | Selection and focus        |
| `--ngx-org-card-background`, `-color`, `-muted-color` | Card colors                |
| `--ngx-org-card-border-color`, `-radius`, `-shadow`   | Card frame                 |
| `--ngx-org-card-width`, `-padding`                    | Size of the default card   |
| `--ngx-org-avatar-size`, `-background`, `-color`      | Avatar of the default card |
| `--ngx-org-connector-color`, `-width`, `-dash`        | Lines between nodes        |

Shortened names continue the first name in their row: `-radius` stands for `--ngx-org-card-radius`.

The chart uses your page's font and follows its [`color-scheme`](https://developer.mozilla.org/docs/Web/CSS/color-scheme). To support both themes on the whole page:

```css
:root {
  color-scheme: light dark;
}
```

![Horizontal chart with curved connectors, in the dark theme](https://raw.githubusercontent.com/mumincelal/ngx-org-chart/main/images/horizontal-dark.png)

## Right-to-left

The chart follows the `dir` attribute of the page or of any element around it. Siblings run from right to left, horizontal charts grow to the left, and arrow keys keep matching what is on screen.

## Server-side rendering

The chart renders on the server with all its cards and connectors. Cards cannot be measured there, so it assumes they have the size of the default card and corrects the layout in the browser. If you use a custom card, set `cardSize` to its size to keep the chart from shifting while the page loads:

```html
<ngx-org-chart [nodes]="nodes" [cardSize]="{ width: 200, height: 90 }" />
```

## Accessibility

The chart is a [tree](https://www.w3.org/WAI/ARIA/apg/patterns/treeview/) to assistive technology and a single <kbd>Tab</kbd> stop, however many nodes or buttons it contains.

| Key                               | Action                                                                                                         |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Arrow keys                        | Move to the parent, first child or sibling, matching what is on screen                                         |
| <kbd>Home</kbd>, <kbd>End</kbd>   | Move to the first or last node                                                                                 |
| <kbd>+</kbd>, <kbd>-</kbd>        | Expand or collapse                                                                                             |
| <kbd>Space</kbd>                  | Select or deselect                                                                                             |
| <kbd>Enter</kbd>                  | Go to the first control in the card, or activate a card without any                                            |
| <kbd>Escape</kbd>                 | Return from a control to its node                                                                              |
| <kbd>M</kbd>                      | Start moving the node, if `movable`. <kbd>Enter</kbd> puts it into the focused node, <kbd>Escape</kbd> cancels |
| <kbd>Shift</kbd> and an arrow key | Move the node one place among its siblings, if `movable`                                                       |

Translate the built-in text with `labels`:

```html
<ngx-org-chart
  [nodes]="nodes"
  [labels]="{ chart: 'Organigramm', expand: 'Ausklappen', collapse: 'Einklappen' }"
/>
```

## Migrating from version 1

| Version 1                                | Version 2                                             |
| ---------------------------------------- | ----------------------------------------------------- |
| `NgxOrgChartModule`                      | Import the `NgxOrgChart` component                    |
| `@import '~ngx-org-chart/_theming.scss'` | Remove it                                             |
| `childs`                                 | `children`, which may be left out                     |
| `name`, `title`, `image` on the node     | The same fields inside `data`                         |
| No id                                    | `id` is required and unique                           |
| `cssClass`                               | A [custom card](#custom-cards) or [theming](#theming) |
| `(itemClick)`                            | `(nodeClick)`                                         |

This converts version 1 nodes:

```ts
import { OrgChartNode } from 'ngx-org-chart';

interface OldNode {
  name: string;
  title: string;
  image: string;
  childs?: OldNode[];
}

function convert(nodes: OldNode[], path = 'node'): OrgChartNode[] {
  return nodes.map(({ name, title, image, childs = [] }, index) => {
    const id = `${path}-${index}`;
    return { id, data: { name, title, image }, children: convert(childs, id) };
  });
}
```

Use ids from your own data if you have them. Generated ones change when nodes move.

## Development

Requires Node.js 24 and [pnpm](https://pnpm.io).

```sh
pnpm install
pnpm exec playwright install chromium webkit

pnpm test          # unit tests
pnpm test:browser  # layout, keyboard and accessibility tests in real browsers
pnpm lint
pnpm build         # writes the package to dist
```

Bug reports and ideas are welcome in the [issues](https://github.com/mumincelal/ngx-org-chart/issues).

## License

[MIT](https://github.com/mumincelal/ngx-org-chart/blob/main/LICENSE) © Mümin Celal Pinar
