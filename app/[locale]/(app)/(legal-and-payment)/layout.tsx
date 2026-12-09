import { LayoutParams } from "@/shared/types/next";

type LocaleParams = Record<string, string> & {
  locale: string;
};

export default function RouteLayout({ children, params: _ }: LayoutParams<LocaleParams>) {
  return (
    <div className="bg-muted/30 text-foreground flex flex-1 flex-col">
      <main className="flex flex-1 flex-col">{children}</main>
    </div>
  );
}
