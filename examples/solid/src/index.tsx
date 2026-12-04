import { render } from "solid-js/web";
import App from "./App.tsx";
import { getLocale, getTextDirection } from "./paraglide/runtime.js";

document.documentElement.lang = getLocale();
document.documentElement.dir = getTextDirection();

render(() => <App />, document.getElementById("root")!);
