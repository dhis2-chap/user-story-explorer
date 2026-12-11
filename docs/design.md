# Visual alignment with Chap

The explorer follows the existing Chap learning-material and Blocks interfaces:

- The same Chap mark and white 60px application header.
- Inter typography, navy headings, slate text and a pale slate canvas.
- Blue actions, white navigation and pale-blue active selections.
- Explicit form labels and a story table instead of decorative dashboard tiles.
- Green for current, blue for planned and yellow for proposed, matching the
  learning-material story browser. Status continues to describe intended support.

DHIS2 colour and spacing variables are imported directly from
`@dhis2/ui-constants` in the root layout. Native controls use those variables.
The full `@dhis2/ui` and `@dhis2/ui-icons` packages currently declare React 16/18
peer support; this app retains React 19 and does not force incompatible peers.

References inspected:

- [Chap Blocks stylesheet](https://github.com/dhis2-chap/chap-blocks/blob/064e868911b1ce2655390c05196eb8091a09e043/apps/blocks-demo/src/style.css).
- [Learning-material theme](https://github.com/dhis2-chap/learning-material/blob/8ce529e9e19fd9df7f9756def115194d610480ae/packages/deck/src/theme.css).
- [Learning-material story browser](https://github.com/dhis2-chap/learning-material/blob/8ce529e9e19fd9df7f9756def115194d610480ae/material/guides/user-stories/src/stories.css).

`public/chap-icon.svg` is the unmodified Chap mark from
[Chap Blocks](https://github.com/dhis2-chap/chap-blocks/blob/064e868911b1ce2655390c05196eb8091a09e043/apps/blocks-demo/src/assets/modeling-icon.svg).
It retains its upstream attribution and terms. Inter is provided by
`@fontsource-variable/inter`, with its license in the package.
