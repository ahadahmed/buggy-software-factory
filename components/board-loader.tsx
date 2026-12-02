"use client";

import { useEffect, useState } from "react";
import { Board } from "@/components/board";
import { getCardStore, type Card } from "@/lib/storage";

// Browser-only: reads cards from storage after mount, then renders the board.
export function BoardLoader() {
  const [cards, setCards] = useState<Card[]>([]);

  useEffect(() => {
    let active = true;
    getCardStore()
      .listCards()
      .then((loaded) => {
        if (active) setCards(loaded);
      });
    return () => {
      active = false;
    };
  }, []);

  return <Board cards={cards} />;
}
