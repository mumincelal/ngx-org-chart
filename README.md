<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/mumincelal/ngx-org-chart/main/images/logo-dark.svg">
    <img src="https://raw.githubusercontent.com/mumincelal/ngx-org-chart/main/images/logo-light.svg" alt="ngx-org-chart" width="379" height="64">
  </picture>
</h1>

<p align="center">
  Interactive, accessible organization charts for Angular.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/ngx-org-chart"><img src="https://img.shields.io/npm/v/ngx-org-chart?color=2f5bd7" alt="npm version"></a>
  <a href="https://www.npmjs.com/package/ngx-org-chart"><img src="https://img.shields.io/npm/dm/ngx-org-chart?color=2f5bd7" alt="npm downloads per month"></a>
  <a href="https://github.com/mumincelal/ngx-org-chart/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/ngx-org-chart?color=2f5bd7" alt="MIT license"></a>
</p>

<p align="center">
  <a href="#getting-started">Getting started</a> ·
  <a href="#guide">Guide</a> ·
  <a href="#api-reference">API reference</a> ·
  <a href="#migrating-from-version-1">Migrating from version 1</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/mumincelal/ngx-org-chart/main/images/chart-dark.png">
    <img src="https://raw.githubusercontent.com/mumincelal/ngx-org-chart/main/images/chart-light.png" alt="An organization chart with four levels. One card is selected, and buttons in the corner zoom the chart.">
  </picture>
</p>

ngx-org-chart draws people, teams, departments or any other hierarchy. Give it your data and you get a chart that people can collapse, search, zoom, rearrange and save as a file, with a mouse, a finger or only a keyboard.

> **Version 2 is in beta.** It is a complete rewrite for current versions of Angular. Please [report](https://github.com/mumincelal/ngx-org-chart/issues) what does not work for you.

## Features

**Show any hierarchy**

- Vertical and horizontal charts, with one or several roots
- Cards of any size, placed without overlaps
- Your own card templates, with typed data
- Elbow, curved or straight connectors, with optional arrows or dots

**Explore it**

- Collapse and expand, and load children only when they are needed
- Zoom, pan, fit to screen, and a minimap for large charts
- Search, and jump to any node
- Export to PNG, SVG and PDF

**Change it**

- Add, update, remove and move nodes
- Drag and drop, with your own rules for what may go where
- Save, reject or undo every change, because your data is never modified in place

**Ship it**

- Full keyboard and screen reader support, and right-to-left layouts
- Thirteen built-in themes, some with real textures, each for light and dark mode, customizable with CSS custom properties
- Server-side rendering and hydration
- Signals, `OnPush` and zoneless ready, with nothing to install besides Angular

## Getting started

### 1. Install

```sh
npm install ngx-org-chart@next
```

| ngx-org-chart | Angular   |
| ------------- | --------- |
| 2.x (beta)    | 21 and 22 |
| 1.x           | 8         |

### 2. Add a chart

Import the component and pass it your nodes. There are no styles to include and no providers to register.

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

### 3. Give it room

The chart grows with its content. Set a height to make it scroll instead:

```css
ngx-org-chart {
  height: 600px;
}
```

## Guide

- [Data](#data)
- [Layout and connectors](#layout-and-connectors)
- [Custom cards](#custom-cards)
- [Selecting and collapsing](#selecting-and-collapsing)
- [Search](#search)
- [Zoom and pan](#zoom-and-pan)
- [Minimap](#minimap)
- [Export](#export)
- [Editing](#editing)
- [Moving nodes](#moving-nodes)
- [Loading children on demand](#loading-children-on-demand)
- [Theming](#theming)
- [Accessibility](#accessibility)
- [Languages and right-to-left](#languages-and-right-to-left)
- [Server-side rendering](#server-side-rendering)

### Data

A node has an `id` that is unique in the chart, and `data` that can be anything. The default card shows a `name`, a `title` and an `image`, with initials in place of a missing image.

```ts
interface OrgChartNode<T = OrgChartCardData> {
  id: string;
  data: T;
  children?: readonly OrgChartNode<T>[];
  hasChildren?: boolean; // see "Loading children on demand"
}
```

If your data comes as rows with a parent id, as most databases return it, `toOrgChartNodes` turns it into nodes:

```ts
import { toOrgChartNodes } from 'ngx-org-chart';

const nodes = toOrgChartNodes([
  { id: 1, parentId: null, name: 'Mira Okafor' },
  { id: 2, parentId: 1, name: 'Jonas Lindqvist' },
]);
```

Tell it where to look when your columns have other names:

```ts
const nodes = toOrgChartNodes(employees, {
  id: (row) => row.employeeId,
  parentId: (row) => row.managerId,
  data: (row) => ({ name: row.fullName, title: row.position }),
});
```

Duplicate ids and cycles throw an error that names the id. A row whose parent is missing becomes a root, with a warning in development.

### Layout and connectors

```html
<ngx-org-chart
  [nodes]="nodes"
  direction="horizontal"
  connectorShape="curve"
  connectorMarker="dot"
/>
```

![A horizontal chart in dark mode, with curved connectors that end in dots](https://raw.githubusercontent.com/mumincelal/ngx-org-chart/main/images/horizontal-dark.png)

`siblingGap` and `levelGap` set the space between cards.

### Custom cards

Put an `ng-template` with `ngxOrgChartCard` inside the chart to design your own cards. They can have any size, and any content:

<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/mumincelal/ngx-org-chart/main/images/cards-dark.png">
    <img src="https://raw.githubusercontent.com/mumincelal/ngx-org-chart/main/images/cards-light.png" alt="A chart of teams with custom cards that show the number of people and open positions">
  </picture>
</p>

```ts
import { NgxOrgChart, NgxOrgChartCard } from 'ngx-org-chart';
```

```html
<ngx-org-chart [nodes]="teams">
  <ng-template [ngxOrgChartCard]="teams" let-node let-selected="selected">
    <div class="team" [class.active]="selected">
      <strong>{{ node.data.name }}</strong>
      <span>{{ node.data.people }} people</span>
      <button type="button" (click)="email(node)">Email</button>
    </div>
  </ng-template>
</ngx-org-chart>
```

Passing the nodes to `ngxOrgChartCard` is optional. It tells the compiler the type of `node.data`.

| Variable    | Type                     | Description                                      |
| ----------- | ------------------------ | ------------------------------------------------ |
| `let-node`  | `OrgChartNode<T>`        | The node                                         |
| `level`     | `number`                 | Depth in the chart, 0 for a root                 |
| `selected`  | `boolean`                | Whether the node is selected                     |
| `collapsed` | `boolean`                | Whether its children are hidden                  |
| `toggle`    | `() => void`             | Collapses or expands the node                    |
| `add`       | `(node, index?) => void` | Adds a node below this one                       |
| `update`    | `(data) => void`         | Replaces the data of this node                   |
| `remove`    | `() => void`             | Removes the node and everything below it         |
| `move`      | `() => void`             | Lets the reader choose a new parent for the node |

`add`, `update`, `remove` and `move` need the nodes to be bound both ways, see [Editing](#editing).

### Selecting and collapsing

Both are lists of ids that you can read, set and bind:

```html
<ngx-org-chart
  [nodes]="nodes"
  selectionMode="multiple"
  [(selectedIds)]="selectedIds"
  [(collapsedIds)]="collapsedIds"
/>
```

`expandAll()` and `collapseAll()` do what they say. Set `[collapsible]="false"` to keep every branch open.

### Search

The chart finds nodes and jumps to them, even inside collapsed branches. The search box is yours to design:

```html
<input type="search" aria-label="Search" #box (keydown.enter)="jumpTo(chart, box.value)" />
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

Every word has to occur in the name or title. Case and accents do not matter, so `ines` finds "Inês". Pass a function to `searchWith` to look at other data:

```ts
readonly byEmail = (node: OrgChartNode<Employee>, text: string) => node.data.email.includes(text);
```

### Zoom and pan

| Input                                                 | Action  |
| ----------------------------------------------------- | ------- |
| Wheel, or one finger                                  | Scrolls |
| <kbd>Ctrl</kbd> or <kbd>Cmd</kbd> and wheel, or pinch | Zooms   |
| Dragging the background with a mouse                  | Pans    |

Show buttons as well, for people who cannot pinch or hold a key:

```html
<ngx-org-chart [nodes]="nodes" zoomControls />
```

The plain wheel scrolls so that the chart does not trap people on their way down the page. If yours fills the screen, add `wheelZoom` to zoom with the wheel alone.

### Minimap

<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/mumincelal/ngx-org-chart/main/images/minimap-dark.png">
    <img src="https://raw.githubusercontent.com/mumincelal/ngx-org-chart/main/images/minimap-light.png" alt="A chart that is wider than its view. A minimap in the corner marks the part that is visible.">
  </picture>
</p>

An overview of a large chart that marks the part in view. Click or drag it to go elsewhere. It is a separate import, so you only ship it if you use it:

```ts
import { NgxOrgChartMinimap } from 'ngx-org-chart/minimap';
```

```html
<div class="frame">
  <ngx-org-chart #chart [nodes]="nodes" />
  <ngx-org-chart-minimap [chart]="chart" />
</div>
```

Place and size it with CSS:

```css
.frame {
  position: relative;
}
ngx-org-chart-minimap {
  position: absolute;
  bottom: 1rem;
  inset-inline-start: 1rem;
}
```

### Export

Save the whole chart, including what is scrolled out of view. This is a separate import too:

```ts
import { downloadOrgChart, exportOrgChart } from 'ngx-org-chart/export';

async save(chart: NgxOrgChart): Promise<void> {
  await downloadOrgChart(chart, 'team.pdf'); // or .png, .svg
}

async upload(chart: NgxOrgChart): Promise<void> {
  const file: Blob = await exportOrgChart(chart, 'png');
}
```

```html
<ngx-org-chart #chart [nodes]="nodes" />
<button type="button" (click)="save(chart)">Save as PDF</button>
```

Both functions take options as their last argument:

| Option       | Type     | Default                 | Description                                       |
| ------------ | -------- | ----------------------- | ------------------------------------------------- |
| `scale`      | `number` | `2`                     | Pixels in the picture for each pixel on screen    |
| `background` | `string` | background of your page | Any CSS color, or `'transparent'` for PNG and SVG |
| `padding`    | `number` | `24`                    | Space around the chart, in pixels                 |

The file looks like the chart on screen, with your templates, styles and fonts. Collapsed nodes stay collapsed, so call `chart.expandAll()` first to include everything.

<details>
<summary><strong>What to know about each format</strong></summary>

- **PNG and PDF** are limited to about 16,000 pixels on a side, which is what browsers can draw. Larger charts are scaled down to fit. SVG has no such limit.
- **PDF** files have one page with a picture of the chart, so its text cannot be selected.
- **SVG** files are meant for browsers. Most drawing programs do not show the HTML inside them, and Safari only shows them right at their original size.
- **Images from other sites** have to be [served with CORS headers](https://developer.mozilla.org/docs/Web/HTML/How_to/CORS_enabled_image). Without them browsers do not let a page read the image, and the default card shows initials instead.
- **A content security policy** has to allow `data:` in `img-src` and `font-src`.

</details>

### Editing

Bind the nodes both ways and call the chart's methods:

```html
<ngx-org-chart #chart [(nodes)]="nodes" />
<button type="button" (click)="chart.addNode({ id: 'new', data: { name: 'New' } }, 'mira')">
  Add
</button>
```

The same actions are available inside [custom cards](#custom-cards):

```html
<ng-template [ngxOrgChartCard]="nodes()" let-node let-remove="remove">
  {{ node.data.name }}
  <button type="button" (click)="remove()">Remove</button>
</ng-template>
```

There are no built-in forms, because only you know what is in your data.

**Your nodes are never modified.** Every change arrives as a new array, and the chart shows it once you pass it back. That makes three things easy:

- **Save**: `[(nodes)]` passes the new array back at once.
- **Reject**: bind `[nodes]` one way, and only set the new nodes when your server agrees, as shown below.
- **Undo**: keep the old array, and set it again.

### Moving nodes

Add `movable` to let people move a node, together with everything below it:

```html
<ngx-org-chart [nodes]="nodes()" movable [canDrop]="canDrop" (nodeMove)="save($event)" />
```

```ts
readonly canDrop = ({ parent }: OrgChartMove) => parent?.id !== 'board';

async save(move: OrgChartMoveEvent): Promise<void> {
  if (await this.api.move(move.node.id, move.parent?.id ?? null, move.index)) {
    this.nodes.set(move.nodes);
  }
}
```

| With                | How                                                                             |
| ------------------- | ------------------------------------------------------------------------------- |
| Mouse               | Drag a card onto another to put it inside, or between two cards to reorder them |
| Touch               | The same, after a long press                                                    |
| Keyboard            | Press <kbd>M</kbd>, go to the new parent, press <kbd>Enter</kbd>                |
| Clicks, no dragging | Call `move()` from a button in the card, then click the new parent              |

`canDrop` adds your own rules. A node can never go below itself. Dragging does not turn a node into a root either, since that would be easy to do by accident. Use `moveNode(id, null)` for that.

### Loading children on demand

Mark nodes that have more below them with `hasChildren`, and pass a function that returns a promise or an observable:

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

It is called when the node is first expanded. If it fails, the reader can try again, and Angular's `ErrorHandler` receives the error. `search()` and `expandAll()` only cover nodes that are loaded.

### Theming

Pick one of the built-in themes with `theme`. A [minimap](#minimap) takes over the theme of its chart.

```html
<ngx-org-chart [nodes]="nodes" theme="corporate" />
```

| Theme                                | Look                                                                                                         |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| `default`                            | Neutral cards with blue highlights                                                                           |
| `ocean`, `forest`, `sunset`, `mono`  | Tinted cards in teal, green or orange, or plain black and white                                              |
| `corporate`                          | Solid navy cards with white text                                                                             |
| `executive`                          | Charcoal cards with gold details                                                                             |
| `paper`                              | Cream sheets that lift off the page                                                                          |
| `glass`                              | Frosted, see-through cards. Made for pages with a picture or a gradient                                      |
| `wood`, `marble`, `metal`, `leather` | Cards with a texture. Oak, white marble and steel turn into walnut, black marble and dark steel in dark mode |

<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/mumincelal/ngx-org-chart/main/images/themes-dark.png">
    <img src="https://raw.githubusercontent.com/mumincelal/ngx-org-chart/main/images/themes-light.png" alt="The same chart in the themes ocean, forest, sunset, mono, corporate, executive, paper and glass">
  </picture>
</p>

<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/mumincelal/ngx-org-chart/main/images/textures-dark.png">
    <img src="https://raw.githubusercontent.com/mumincelal/ngx-org-chart/main/images/textures-light.png" alt="The same chart in the themes wood, marble, metal and leather, with textured cards">
  </picture>
</p>

Textures are drawn by the browser, so there are no files to serve. A content security policy has to allow `data:` in `img-src`. Without that, cards show a plain color.

The cards of `corporate`, `executive` and `leather` are dark in light mode too. [Custom cards](#custom-cards) inherit a text color that fits, so avoid fixed colors in them.

Every theme uses the font of your page and has colors for light and dark mode. Which ones you see depends on the [`color-scheme`](https://developer.mozilla.org/docs/Web/CSS/color-scheme) of your page. This follows the reader's system setting:

```css
:root {
  color-scheme: light dark;
}
```

To match your own design, set custom properties on the chart or on anything around it. They win over every theme:

```css
ngx-org-chart {
  --ngx-org-accent-color: rebeccapurple;
  --ngx-org-connector-width: 2px;
  --ngx-org-connector-dash: 6 4;
}
```

| Property                                                                             | Styles                       |
| ------------------------------------------------------------------------------------ | ---------------------------- |
| `--ngx-org-accent-color`                                                             | Selection, focus and minimap |
| `--ngx-org-card-background`, `--ngx-org-card-color`, `--ngx-org-card-muted-color`    | Card colors                  |
| `--ngx-org-card-border-color`, `--ngx-org-card-radius`, `--ngx-org-card-shadow`      | Card frame                   |
| `--ngx-org-card-width`, `--ngx-org-card-padding`                                     | Size of the default card     |
| `--ngx-org-avatar-size`, `--ngx-org-avatar-background`, `--ngx-org-avatar-color`     | Avatar of the default card   |
| `--ngx-org-connector-color`, `--ngx-org-connector-width`, `--ngx-org-connector-dash` | Connectors                   |

### Accessibility

Assistive technology sees the chart as a [tree](https://www.w3.org/WAI/ARIA/apg/patterns/treeview/). It is a single <kbd>Tab</kbd> stop, however many cards and buttons it has. Cards, the buttons inside them and moves all work with a keyboard:

| Key                               | Action                                                                                                         |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Arrow keys                        | Go to the parent, first child or sibling, whichever is in that direction on screen                             |
| <kbd>Home</kbd>, <kbd>End</kbd>   | Go to the first or last node                                                                                   |
| <kbd>+</kbd>, <kbd>-</kbd>        | Expand or collapse                                                                                             |
| <kbd>Space</kbd>                  | Select or deselect                                                                                             |
| <kbd>Enter</kbd>                  | Go to the first control in the card, or activate a card without any                                            |
| <kbd>Escape</kbd>                 | Return from a control to its card                                                                              |
| <kbd>M</kbd>                      | Start moving the node, if `movable`. <kbd>Enter</kbd> puts it into the focused node, <kbd>Escape</kbd> cancels |
| <kbd>Shift</kbd> and an arrow key | Move the node one place among its siblings, if `movable`                                                       |

The minimap is hidden from assistive technology, because the chart can be used in full without it.

### Languages and right-to-left

Translate the built-in text with `labels`:

```html
<ngx-org-chart
  [nodes]="nodes"
  [labels]="{ chart: 'Organigramm', expand: 'Ausklappen', collapse: 'Einklappen' }"
/>
```

The chart follows the `dir` attribute of the page or of any element around it. Siblings then run from right to left, horizontal charts grow to the left, and arrow keys keep matching what is on screen.

### Server-side rendering

The server renders the chart with all its cards and connectors. It cannot measure cards, so it assumes the size of the default one, and the browser corrects the layout. Set `cardSize` when you use custom cards, to keep the chart from shifting while the page loads:

```html
<ngx-org-chart [nodes]="nodes" [cardSize]="{ width: 200, height: 90 }" />
```

## API reference

### Inputs

| Input                | Type                                 | Default        | Description                                                             |
| -------------------- | ------------------------------------ | -------------- | ----------------------------------------------------------------------- |
| `nodes`              | `OrgChartNode<T>[]`                  | `[]`           | The roots of the chart, with nested children. Supports `[(nodes)]`      |
| `direction`          | `'vertical' \| 'horizontal'`         | `'vertical'`   | The way the chart grows from root to children                           |
| `connectorShape`     | `'elbow' \| 'curve' \| 'straight'`   | `'elbow'`      | Shape of the lines between nodes                                        |
| `connectorMarker`    | `'none' \| 'arrow' \| 'dot'`         | `'none'`       | What is drawn where a line meets the child                              |
| `theme`              | `OrgChartTheme`                      | `'default'`    | The look of the chart, see [theming](#theming)                          |
| `siblingGap`         | `number`                             | `24`           | Pixels between neighbouring cards                                       |
| `levelGap`           | `number`                             | `56`           | Pixels between one level and the next                                   |
| `collapsible`        | `boolean`                            | `true`         | Whether readers can collapse and expand nodes                           |
| `collapsedIds`       | `string[]`                           | `[]`           | Collapsed nodes. Supports `[(collapsedIds)]`                            |
| `selectionMode`      | `'none' \| 'single' \| 'multiple'`   | `'single'`     | How many nodes can be selected                                          |
| `selectedIds`        | `string[]`                           | `[]`           | Selected nodes. Supports `[(selectedIds)]`                              |
| `zoom`               | `number`                             | `1`            | Zoom level, 1 is the original size. Supports `[(zoom)]`                 |
| `minZoom`, `maxZoom` | `number`                             | `0.1`, `2`     | Limits of the zoom level                                                |
| `wheelZoom`          | `boolean`                            | `false`        | Zooms with the wheel alone, without a modifier key                      |
| `zoomControls`       | `boolean`                            | `false`        | Shows buttons to zoom and to fit the chart to the screen                |
| `movable`            | `boolean`                            | `false`        | Lets people move nodes by dragging, or with the keyboard                |
| `canDrop`            | `(move: OrgChartMove<T>) => boolean` | allows all     | Blocks moves that make no sense for your data                           |
| `loadChildren`       | `(node) => Promise \| Observable`    | none           | Loads the children of nodes marked with `hasChildren`                   |
| `searchWith`         | `(node, text) => boolean`            | name and title | Decides what `search()` finds                                           |
| `labels`             | `Partial<OrgChartLabels>`            | English        | Built-in text, for translations                                         |
| `cardSize`           | `{ width: number; height: number }`  | default card   | Expected card size, for [server-side rendering](#server-side-rendering) |

### Outputs

| Output        | Type                   | Description                                                                    |
| ------------- | ---------------------- | ------------------------------------------------------------------------------ |
| `nodeClick`   | `OrgChartNode<T>`      | A card was clicked, or activated with <kbd>Enter</kbd>                         |
| `nodesChange` | `OrgChartNode<T>[]`    | All nodes with a change applied, for `[(nodes)]`                               |
| `nodeMove`    | `OrgChartMoveEvent<T>` | A node was moved. Has the node, its old and new place, and all resulting nodes |

### Methods

| Method                            | Description                                                                                |
| --------------------------------- | ------------------------------------------------------------------------------------------ |
| `search(text)`                    | Returns the nodes that match, in reading order                                             |
| `focusNode(id)`                   | Expands what hides a node, scrolls to it and focuses it. Returns `false` for an unknown id |
| `expandAll()`, `collapseAll()`    | Expands every node, or leaves only the roots                                               |
| `fit()`                           | Zooms out until the whole chart is visible                                                 |
| `zoomIn()`, `zoomOut()`           | Changes the zoom level by one step                                                         |
| `centerOn({ x, y })`              | Scrolls a point of the `layout` to the middle                                              |
| `addNode(node, parentId, index?)` | Adds a node below a parent, or as a root for `null`                                        |
| `updateNode(id, data)`            | Replaces the data of a node                                                                |
| `removeNode(id)`                  | Removes a node and everything below it                                                     |
| `moveNode(id, parentId, index?)`  | Moves a node, or makes it a root for `null`                                                |
| `startMove(id)`, `cancelMove()`   | Lets the reader choose a new parent for a node, or stops that                              |

### Properties

For building your own additions, as the minimap does:

| Property      | Type                           | Description                                                                   |
| ------------- | ------------------------------ | ----------------------------------------------------------------------------- |
| `layout`      | `Signal<OrgChartLayout>`       | Size of the chart and the place of every visible card, at original size       |
| `visibleArea` | `Signal<OrgChartRect \| null>` | The part of the layout that is in view. `null` on the server or without nodes |
| `element`     | `HTMLElement`                  | The element of the chart                                                      |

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

<details>
<summary><strong>A function that converts version 1 nodes</strong></summary>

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

</details>

## Contributing

Bug reports and ideas are welcome in the [issues](https://github.com/mumincelal/ngx-org-chart/issues). To work on the code, you need Node.js 24 and [pnpm](https://pnpm.io):

```sh
pnpm install
pnpm exec playwright install chromium webkit

pnpm test          # unit tests
pnpm test:browser  # layout, keyboard and accessibility tests in real browsers
pnpm lint
pnpm build         # writes the package to dist
```

## License

[MIT](https://github.com/mumincelal/ngx-org-chart/blob/main/LICENSE) © Mümin Celal Pinar
