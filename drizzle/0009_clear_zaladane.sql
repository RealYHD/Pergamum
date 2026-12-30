ALTER TABLE "api_token" ADD COLUMN "library_id" uuid;--> statement-breakpoint
ALTER TABLE "api_token" ADD COLUMN "max_role" text DEFAULT 'full' NOT NULL;--> statement-breakpoint
ALTER TABLE "api_token" ADD CONSTRAINT "api_token_library_id_library_id_fk" FOREIGN KEY ("library_id") REFERENCES "public"."library"("id") ON DELETE cascade ON UPDATE no action;