ALTER TABLE "card_counts" ADD COLUMN "version" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "pending_trades" ADD COLUMN "version" integer DEFAULT 0 NOT NULL;