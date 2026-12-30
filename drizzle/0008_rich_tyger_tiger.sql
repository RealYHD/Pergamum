CREATE TABLE "library_invite" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"library_id" uuid NOT NULL,
	"email" text NOT NULL,
	"role" text DEFAULT 'viewer' NOT NULL,
	"token_hash" text NOT NULL,
	"created_by" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"accepted_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "library_invite" ADD CONSTRAINT "library_invite_library_id_library_id_fk" FOREIGN KEY ("library_id") REFERENCES "public"."library"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "library_invite" ADD CONSTRAINT "library_invite_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "library_invite_token_hash_idx" ON "library_invite" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "library_invite_library_idx" ON "library_invite" USING btree ("library_id");--> statement-breakpoint
CREATE INDEX "library_invite_email_idx" ON "library_invite" USING btree ("email");