import { Modal, Platform } from "obsidian";
import "../helpers/date-utils";
import IW from "../main";

export abstract class ModalBase extends Modal {
  protected plugin: IW;

  constructor(plugin: IW) {
    super(plugin.app);
    this.plugin = plugin;
    this.contentEl.addClass("iw-form");
  }

  protected focusField(input: HTMLInputElement) {
    // Let touch users open the keyboard only when they need it.
    if (Platform.isMobile) return;
    input.focus();
    input.select();
  }

  onClose() {
    let { contentEl } = this;
    contentEl.empty();
  }
}
