// Focus when a sheet or dialog opens. On a touch screen a focused field brings the keyboard up over what is being shown,
// so there the container takes the focus and a field gets it from a tap.
export const shouldAutoFocusInput = () => !window.matchMedia('(pointer: coarse), (hover: none)').matches;

export const opensKeyboard = (el: Element) => el.matches('input,textarea,select,[contenteditable]:not([contenteditable="false"])');
