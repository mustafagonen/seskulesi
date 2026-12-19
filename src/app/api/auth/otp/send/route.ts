import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { Resend } from 'resend';
import { getMailSettings } from '@/lib/system-settings';

export async function POST(request: Request) {
  try {
    const { email } = await request.json();

    if (!email || !email.includes('@')) {
      return NextResponse.json({ error: 'Geçerli bir e-posta adresi girin.' }, { status: 400 });
    }

    // Generate 6 digit OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    // Store in Firestore
    await adminDb.collection('otp_codes').doc(email).set({
      email,
      code: otp,
      expiresAt,
      createdAt: new Date(),
    });

    // Send Email — sağlayıcı ayarları veritabanından (systemSettings/mail)
    const mail = await getMailSettings();
    const resend = mail.resendApiKey ? new Resend(mail.resendApiKey) : null;
    if (resend) {
      try {
        await resend.emails.send({
          from: `${mail.fromName} <${mail.fromAddress}>`,
          to: email,
          subject: 'Ses Kulesi Giriş Kodunuz',
          html: `
            <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 12px;">
              <h2 style="color: #f59e0b; text-align: center;">Ses Kulesi</h2>
              <p style="font-size: 16px; color: #4b5563;">Merhaba,</p>
              <p style="font-size: 16px; color: #4b5563;">Giriş yapmak için aşağıdaki doğrulama kodunu kullanın:</p>
              <div style="background: #f3f4f6; padding: 20px; text-align: center; border-radius: 8px; margin: 20px 0;">
                <span style="font-size: 32px; font-weight: bold; letter-spacing: 5px; color: #111827;">${otp}</span>
              </div>
              <p style="font-size: 14px; color: #6b7280; font-style: italic;">Bu kod 10 dakika boyunca geçerlidir. Eğer bu isteği siz yapmadıysanız bu e-postayı görmezden gelebilirsiniz.</p>
              <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 20px 0;" />
              <p style="font-size: 12px; color: #9ca3af; text-align: center;">Ses Kulesi - Sesli Sohbetin Zirvesi</p>
            </div>
          `,
        });
      } catch (emailErr) {
        console.error('Email sending failed:', emailErr);
        // We still continue because the OTP is in DB for manual entry during dev if needed
      }
    } else {
      console.log('--- [DEV MODE] OTP CODE for', email, 'is', otp, '---');
    }

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    console.error('OTP Send Error:', error);
    return NextResponse.json({ error: 'Kod gönderilirken bir hata oluştu.' }, { status: 500 });
  }
}
