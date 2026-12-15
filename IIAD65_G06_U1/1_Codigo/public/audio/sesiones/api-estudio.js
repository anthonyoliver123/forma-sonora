import { generate } from "../ejemplos/generadores.js";
import { serialize, parse } from "./formato.js";

window.FormaCore = Object.freeze({ generate, serialize, parse });
