import { createContext, type ReactNode, use } from "react";

const PageToolsContext = createContext(false);

/** Shows the tools of the page inside it, around its paper, such as the corner that changes its
 *  paper. A page outside any holder shows none. */
export function PageToolsHolder({ children }: { children: ReactNode }) {
  return <PageToolsContext value>{children}</PageToolsContext>;
}

/** Whether something around the page shows its tools. */
export function useToolsHeld(): boolean {
  return use(PageToolsContext);
}
