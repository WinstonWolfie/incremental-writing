import { AbstractInputSuggest, App } from "obsidian";

export abstract class TextInputSuggest<T> extends AbstractInputSuggest<T> {
  constructor(app: App, protected inputEl: HTMLInputElement) {
    super(app, inputEl);
  }
}
