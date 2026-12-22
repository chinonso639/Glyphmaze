// "Reduce flashing": a setting for people sensitive to flashing lights. Both renderers and the
// overlays ask isCalm() before strobing, flickering or shaking hard.
let calm = false;
export const setCalm = (v: boolean) => { calm = v; };
export const isCalm = () => calm;
