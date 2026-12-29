CREATE TABLE "library_member" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"library_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"role" text DEFAULT 'viewer' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "library_member" ADD CONSTRAINT "library_member_library_id_library_id_fk" FOREIGN KEY ("library_id") REFERENCES "public"."library"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "library_member" ADD CONSTRAINT "library_member_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "library_member_library_user_idx" ON "library_member" USING btree ("library_id","user_id");--> statement-breakpoint
CREATE INDEX "library_member_user_idx" ON "library_member" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "library_member_library_idx" ON "library_member" USING btree ("library_id");--> statement-breakpoint
INSERT INTO "library_member" ("id", "library_id", "user_id", "role", "created_at") SELECT gen_random_uuid(), "id", "owner_id", 'owner', now() FROM "library";