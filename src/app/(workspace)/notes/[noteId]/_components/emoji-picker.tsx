"use client";
"use no memo";

import { useVirtualizer } from "@tanstack/react-virtual";
import emojiData from "emojibase-data/en/compact.json";
import {
  CarFrontIcon,
  FlagIcon,
  HandIcon,
  LightbulbIcon,
  PawPrintIcon,
  SearchIcon,
  ShapesIcon,
  SmileIcon,
  TrophyIcon,
  UtensilsIcon,
  XIcon,
} from "lucide-react";
import {
  useDeferredValue,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Toggle } from "@/components/ui/toggle";
import { fluentEmojiUrl } from "@/lib/emoji";
import { pluralize } from "@/lib/utils";

export type EmojiChoice = {
  emoji: string;
  label: string;
};

const categories = [
  { group: 0, label: "Smileys", icon: SmileIcon },
  { group: 1, label: "People", icon: HandIcon },
  { group: 3, label: "Nature", icon: PawPrintIcon },
  { group: 4, label: "Food", icon: UtensilsIcon },
  { group: 5, label: "Travel", icon: CarFrontIcon },
  { group: 6, label: "Activities", icon: TrophyIcon },
  { group: 7, label: "Objects", icon: LightbulbIcon },
  { group: 8, label: "Symbols", icon: ShapesIcon },
  { group: 9, label: "Flags", icon: FlagIcon },
] as const;

type EmojiData = {
  group?: number;
  hexcode: string;
  label: string;
  order?: number;
  shortcodes?: string[];
  tags?: string[];
  unicode: string;
};

type SearchableEmoji = EmojiData & { artworkUrl: string; search: string };

// Group 2 is skin-tone components, which aren't emoji on their own.
const emojis = emojiData
  .filter(
    (emoji): emoji is EmojiData & { group: number } =>
      typeof emoji.group === "number" && emoji.group !== 2,
  )
  .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
  .map((emoji) => ({ ...emoji, artworkUrl: fluentEmojiUrl(emoji.unicode) }))
  .filter((emoji): emoji is EmojiData & { group: number; artworkUrl: string } =>
    Boolean(emoji.artworkUrl),
  )
  .map<SearchableEmoji>((emoji) => ({
    ...emoji,
    search: [emoji.label, ...(emoji.tags ?? []), ...(emoji.shortcodes ?? [])]
      .join(" ")
      .toLocaleLowerCase(),
  }));

const GRID_GAP = 4;
const GRID_PADDING = 16;
const GRID_MAX_HEIGHT = 256;
const GRID_MIN_ITEM_WIDTH = 42;
const GRID_FALLBACK_COLUMNS = 8;

export function EmojiPicker({
  onSelect,
  onClose,
}: {
  onSelect: (emoji: EmojiChoice) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);
  const [gridWidth, setGridWidth] = useState(0);
  const gridRef = useRef<HTMLDivElement>(null);
  const deferredQuery = useDeferredValue(query.trim().toLocaleLowerCase());

  const matches = useMemo(() => {
    const terms = deferredQuery.split(/\s+/).filter(Boolean);
    return terms.length
      ? emojis.filter((emoji) =>
          terms.every((term) => emoji.search.includes(term)),
        )
      : emojis.filter((emoji) => emoji.group === group);
  }, [deferredQuery, group]);

  const availableWidth = Math.max(0, gridWidth - GRID_PADDING);
  const columnCount = availableWidth
    ? Math.max(
        1,
        Math.floor(
          (availableWidth + GRID_GAP) / (GRID_MIN_ITEM_WIDTH + GRID_GAP),
        ),
      )
    : GRID_FALLBACK_COLUMNS;
  const itemSize = availableWidth
    ? (availableWidth - GRID_GAP * (columnCount - 1)) / columnCount
    : GRID_MIN_ITEM_WIDTH;
  const rowSize = itemSize + GRID_GAP;
  const rowCount = Math.ceil(matches.length / columnCount);

  const rowVirtualizer = useVirtualizer({
    count: rowCount,
    estimateSize: () => rowSize,
    getScrollElement: () => gridRef.current,
    overscan: 3,
  });

  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;

    // Fires once on observe, so this also takes the initial measurement.
    const observer = new ResizeObserver(() => setGridWidth(grid.clientWidth));
    observer.observe(grid);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    rowVirtualizer.measure();
  }, [rowSize, rowVirtualizer]);

  const resetGrid = () => {
    setActiveIndex(0);
    if (gridRef.current) gridRef.current.scrollTop = 0;
  };

  const gridHeight =
    matches.length === 0
      ? 88
      : Math.min(
          GRID_MAX_HEIGHT,
          rowCount * rowSize - GRID_GAP + GRID_PADDING + 2,
        );

  const focusEmoji = (index: number) => {
    const nextIndex = Math.max(0, Math.min(matches.length - 1, index));
    setActiveIndex(nextIndex);
    rowVirtualizer.scrollToIndex(Math.floor(nextIndex / columnCount), {
      align: "auto",
    });

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        gridRef.current
          ?.querySelector<HTMLButtonElement>(
            `[data-emoji-index="${nextIndex}"]`,
          )
          ?.focus();
      });
    });
  };

  return (
    <section
      className="border-t bg-muted/40 px-3 py-3"
      aria-label="Emoji picker"
    >
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <SearchIcon
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            autoFocus
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              resetGrid();
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") onClose();
            }}
            placeholder="Search emoji"
            aria-label="Search emoji"
            className="bg-background pl-8"
          />
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={onClose}
          aria-label="Close emoji picker"
        >
          <XIcon />
        </Button>
      </div>

      {!deferredQuery && (
        <div
          className="mt-2 flex gap-0.5 overflow-x-auto"
          role="toolbar"
          aria-label="Emoji categories"
        >
          {categories.map((category) => {
            const Icon = category.icon;
            return (
              <Toggle
                key={category.group}
                size="sm"
                pressed={group === category.group}
                onClick={() => {
                  setGroup(category.group);
                  resetGrid();
                }}
                aria-label={category.label}
                title={category.label}
              >
                <Icon />
              </Toggle>
            );
          })}
        </div>
      )}

      <div
        ref={gridRef}
        className="mt-2 overflow-y-auto rounded-lg border bg-background p-2"
        role="group"
        aria-label={deferredQuery ? "Emoji search results" : "Emoji"}
        style={{ height: gridHeight }}
      >
        {matches.length > 0 ? (
          <div
            className="relative w-full"
            style={{ height: rowVirtualizer.getTotalSize() }}
          >
            {rowVirtualizer.getVirtualItems().map((virtualRow) => {
              const firstIndex = virtualRow.index * columnCount;
              const rowEmojis = matches.slice(
                firstIndex,
                firstIndex + columnCount,
              );

              return (
                <div
                  key={virtualRow.key}
                  className="absolute top-0 left-0 grid w-full gap-1"
                  style={{
                    gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))`,
                    height: itemSize,
                    transform: `translateY(${virtualRow.start}px)`,
                  }}
                >
                  {rowEmojis.map((emoji, columnIndex) => {
                    const emojiIndex = firstIndex + columnIndex;

                    return (
                      <Button
                        key={emoji.hexcode}
                        variant="ghost"
                        data-emoji-index={emojiIndex}
                        tabIndex={emojiIndex === activeIndex ? 0 : -1}
                        aria-label={`Insert ${emoji.label}`}
                        title={emoji.label}
                        onFocus={() => setActiveIndex(emojiIndex)}
                        onKeyDown={(event) => {
                          let nextIndex: number | undefined;

                          if (event.key === "ArrowRight")
                            nextIndex = emojiIndex + 1;
                          else if (event.key === "ArrowLeft")
                            nextIndex = emojiIndex - 1;
                          else if (event.key === "ArrowDown")
                            nextIndex = emojiIndex + columnCount;
                          else if (event.key === "ArrowUp")
                            nextIndex = emojiIndex - columnCount;
                          else if (event.key === "Home")
                            nextIndex =
                              Math.floor(emojiIndex / columnCount) *
                              columnCount;
                          else if (event.key === "End")
                            nextIndex = Math.min(
                              matches.length - 1,
                              Math.ceil((emojiIndex + 1) / columnCount) *
                                columnCount -
                                1,
                            );

                          if (nextIndex === undefined) return;
                          event.preventDefault();
                          focusEmoji(nextIndex);
                        }}
                        onClick={() =>
                          onSelect({ emoji: emoji.unicode, label: emoji.label })
                        }
                        className="h-full min-h-10 w-full min-w-0 p-1"
                      >
                        {/* Tiny CDN artwork in a virtualised grid; next/image adds nothing here. */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={emoji.artworkUrl}
                          alt=""
                          width={24}
                          height={24}
                          loading="lazy"
                          decoding="async"
                          draggable={false}
                          className="size-6"
                        />
                      </Button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        ) : (
          <p className="px-3 py-8 text-center text-sm text-muted-foreground">
            No emoji match “{query.trim()}”.
          </p>
        )}
      </div>

      <div className="mt-2 flex items-center justify-between gap-4 text-xs text-muted-foreground">
        <p className="tabular-nums">{pluralize(matches.length, "emoji")}</p>
        <a
          href="https://github.com/microsoft/fluentui-emoji"
          target="_blank"
          rel="noreferrer"
          className="underline-offset-2 hover:text-foreground hover:underline"
        >
          Artwork: Microsoft Fluent Emoji (MIT)
        </a>
      </div>
    </section>
  );
}
