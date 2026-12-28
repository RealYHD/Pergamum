CREATE TABLE "extension_device" (
	"code" text PRIMARY KEY NOT NULL,
	"user_id" text,
	"expires_at" timestamp NOT NULL,
	"approved_at" timestamp,
	"consumed" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "extension_device" ADD CONSTRAINT "extension_device_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;