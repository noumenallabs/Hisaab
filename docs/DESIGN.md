# Design principles

Points marked (assumed) were inferred from the code and need the owner to confirm them.

- Phone first, with the feel of a native iOS app: grouped lists, clear cards, bottom sheets.
- Use the tokens in `src/index.css`, which cover light and dark. Do not add raw colours to components.
- Blue is for actions, green for money owed to you, red for money you owe. Always add words or a sign, not colour alone.
- Show the amount before the explanation, with its currency, and in line with its neighbours.
- Touch targets are at least 44 px, and the fixed bottom bar never covers content.
- Text contrast meets WCAG AA. Some current colours do not yet; fix them in the tokens.
- Every screen has a loading, empty, offline and error state that says what to do next.
