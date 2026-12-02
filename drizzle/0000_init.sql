CREATE TABLE `cards` (
	`id` text PRIMARY KEY NOT NULL,
	`company` text NOT NULL,
	`role` text NOT NULL,
	`link` text NOT NULL,
	`notes` text NOT NULL,
	`status` text NOT NULL,
	`follow_up_date` text,
	`position` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `meta` (
	`id` integer PRIMARY KEY NOT NULL,
	`data_version` integer NOT NULL,
	`revision` integer NOT NULL
);

--> statement-breakpoint
-- Added by hand: the one meta row, at card format version 2.
INSERT INTO `meta` (`id`, `data_version`, `revision`) VALUES (1, 2, 0);
--> statement-breakpoint
-- Added by hand: every change to a card raises the revision, in the same
-- transaction, so clients can see that something changed.
CREATE TRIGGER `cards_revision_insert` AFTER INSERT ON `cards`
BEGIN
	UPDATE `meta` SET `revision` = `revision` + 1 WHERE `id` = 1;
END;
--> statement-breakpoint
CREATE TRIGGER `cards_revision_update` AFTER UPDATE ON `cards`
BEGIN
	UPDATE `meta` SET `revision` = `revision` + 1 WHERE `id` = 1;
END;
--> statement-breakpoint
CREATE TRIGGER `cards_revision_delete` AFTER DELETE ON `cards`
BEGIN
	UPDATE `meta` SET `revision` = `revision` + 1 WHERE `id` = 1;
END;
