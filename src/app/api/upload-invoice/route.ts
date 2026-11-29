import { NextResponse } from "next/server";
import { v2 as cloudinary } from "cloudinary";

cloudinary.config({
  cloud_name: process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

export async function POST(request: Request) {
  try {
    const { file, oldPublicId } = await request.json();

    if (!file) {
      return NextResponse.json(
        { error: "File data is required" },
        { status: 400 }
      );
    }

    if (oldPublicId) {
      try {
        await cloudinary.uploader.destroy(oldPublicId, { resource_type: "auto" });
      } catch (err) {
        console.warn("Failed to delete old invoice file:", err);
      }
    }

    const uploadResponse = await cloudinary.uploader.upload(file, {
      folder: "task_manager_invoices",
      resource_type: "auto",
    });

    return NextResponse.json({
      url: uploadResponse.secure_url,
      publicId: uploadResponse.public_id,
      format: uploadResponse.format,
    });
  } catch (error: any) {
    console.error("Cloudinary invoice upload error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to upload file" },
      { status: 500 }
    );
  }
}
