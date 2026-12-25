"use client";
import { useState } from "react";
import { CopyButton } from "@/components/copy-button";
import { Field } from "@/components/crm-parts";
import { SingleChoice } from "@/components/task-options";
import { buildLink, LINKS, PAGES, slug } from "@/lib/crm/origin";

/** O link certo para cada lugar: é ele que diz ao CRM de onde o lead veio. */
export function CrmLinks() {
  const [id, setId] = useState("meta");
  const [page, setPage] = useState(PAGES[0].id);
  const [campaign, setCampaign] = useState("");
  const [content, setContent] = useState("");
  const preset = LINKS.find((item) => item.id === id)!;
  const link = buildLink(id, page, { campaign, content });
  const ad = Boolean(preset.auto);
  return (
    <div className="ct-layout crm-links">
      <section className="pl-surface ct-block">
        <h2>Montar link</h2>
        <p>Todo link que levar ao site sai daqui. Assim cada lead chega dizendo de onde veio.</p>
        <div className="ct-cells">
          <Field label="Onde vai usar" wide>{() => <SingleChoice title="Onde vai usar" value={id} choose={(next) => { setId(next); setContent(""); }} buttonClass="pc-select" options={() => LINKS.map((item) => ({ id: item.id, label: item.label, group: item.auto ? "Anúncio" : "Sem anúncio" }))}><span>{preset.label}</span></SingleChoice>}</Field>
          <Field label="Página" wide>{() => <SingleChoice title="Página" value={page} choose={setPage} buttonClass="pc-select" options={() => PAGES.map((item) => ({ id: item.id, label: item.label, hint: item.hint }))}><span>{PAGES.find((item) => item.id === page)?.hint}</span></SingleChoice>}</Field>
          {!preset.auto?.campaign ? <Field label="Campanha" wide hint={campaign ? `Vai no link como ${slug(campaign)}` : ad ? "O mesmo nome da campanha no Google." : "Um nome para o assunto: institucional, dia das mães…"}>{(field) => <input id={field} className="vz-input" maxLength={80} value={campaign} onChange={(event) => setCampaign(event.target.value)} />}</Field> : null}
          {!preset.auto?.content ? <Field label={id === "indicacao" ? "Nome do parceiro" : "Lugar do link"} wide>{(field) => <><input id={field} className="vz-input" maxLength={80} value={content} onChange={(event) => setContent(event.target.value)} />{preset.places ? <span className="crm-reasons">{preset.places.map((place) => <button type="button" key={place} aria-pressed={content === place} onClick={() => setContent(place)}>{place}</button>)}</span> : null}</>}</Field> : null}
        </div>
      </section>
      <section className="pl-surface ct-block crm-link">
        <h2>{ad ? "O que colar no anúncio" : "Seu link"}</h2>
        {link.missing ? <p>Escreva o nome da campanha para o link ficar pronto.</p> : (
          <>
            <code>{ad ? link.params : link.url}</code>
            <CopyButton key={link.url} text={() => (ad ? link.params : link.url)} label={ad ? "Copiar" : "Copiar link"} />
          </>
        )}
        <p>{preset.where}</p>
        {ad ? <><h3>Endereço da página</h3><code>{page}</code><CopyButton key={page} text={() => page} label="Copiar endereço" /></> : null}
        <h3>O padrão</h3>
        <dl className="ct-facts">
          <div><dt>utm_source</dt><dd>Onde a pessoa estava<small>instagram, google, tiktok, whatsapp, email</small></dd></div>
          <div><dt>utm_medium</dt><dd>Como ela chegou<small>paid_social e cpc são anúncio. social, mensagem, email e impresso não são.</small></dd></div>
          <div><dt>utm_campaign</dt><dd>A campanha<small>No anúncio do Instagram e do TikTok, o nome entra sozinho.</small></dd></div>
          <div><dt>utm_term</dt><dd>O conjunto ou a palavra buscada</dd></div>
          <div><dt>utm_content</dt><dd>O anúncio ou o lugar do link<small>bio, stories, assinatura</small></dd></div>
        </dl>
        <p>Dê nomes claros às campanhas e aos anúncios: é o nome deles que aparece no lead. E não renomeie depois de publicar, porque o Instagram continua mandando o nome antigo.</p>
      </section>
    </div>
  );
}
