import { expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import SummaryError from "@/app/(workspace)/summary/error";

it("offers a retry when the summary segment fails to load", () => {
  const retry = vi.fn();
  const view = SummaryError({ retry });
  expect(renderToStaticMarkup(view)).toContain("Ringkasan belum bisa dimuat");
  const button = view.props.children[1];
  expect(button.props.children).toBe("Muat ulang");
  button.props.onClick();
  expect(retry).toHaveBeenCalledOnce();
});
