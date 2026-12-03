-- Each card's status history (#86). Cards already stored start with an empty
-- list: no past entries are made up. Only a column is added and the data
-- version stays at 2, so versions before the history keep working on this
-- database; they record no history and their restores leave it empty.
ALTER TABLE `cards` ADD `history` text DEFAULT '[]' NOT NULL;
