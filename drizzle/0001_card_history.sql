-- Each card's status history (#86). Cards already stored start with an empty
-- list: no past entries are made up.
ALTER TABLE `cards` ADD `history` text DEFAULT '[]' NOT NULL;
--> statement-breakpoint
-- Added by hand: card format version 3. Versions before the history then
-- refuse every change instead of moving cards without recording it.
UPDATE `meta` SET `data_version` = 3 WHERE `id` = 1;
