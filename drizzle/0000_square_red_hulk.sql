CREATE TABLE `voting_rooms` (
	`id` text PRIMARY KEY NOT NULL,
	`location` text NOT NULL,
	`latitude` real,
	`longitude` real,
	`radius_km` integer NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `voting_votes` (
	`id` text PRIMARY KEY NOT NULL,
	`room_id` text NOT NULL,
	`participant_id` text NOT NULL,
	`participant_name` text NOT NULL,
	`first_choice` text NOT NULL,
	`second_choice` text,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`room_id`) REFERENCES `voting_rooms`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `voting_votes_room_participant_idx` ON `voting_votes` (`room_id`,`participant_id`);