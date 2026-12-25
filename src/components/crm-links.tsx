"use client";
// O link certo para cada lugar: é ele que diz ao CRM de onde o lead veio.
import { ArrowUpRight, BookOpen, ChevronRight, Globe, MapPin, Megaphone, MousePointerClick, PencilLine } from "lucide-react";
import { useState } from "react";
import { CopyButton } from "@/components/copy-button";
import { useCrm } from "@/components/crm-context";
import { ChannelMark, ChannelTag, LINK_CHANNEL } from "@/components/crm-icons";
import { Picks } from "@/components/crm-parts";
import { plural } from "@/components/finance-month";
import { buildLink, channelInfo, LINKS, PAGES, slug } from "@/lib/crm/origin";

const NAMES: Record<string, string> = { utm_source: "Onde estava", utm_medium: "Como chegou", utm_campaign: "Campanha", utm_term: "Conjunto ou palavra", utm_content: "Anúncio ou lugar" };
/** O que a plataforma troca pelo nome de verdade na hora do clique. */
const AUTO: Record<string, string> = { "{{site_source_name}}": "Instagram ou Facebook", "{{campaign.name}}": "nome da campanha", "{{adset.name}}": "nome do conjunto", "{{ad.name}}": "nome do anúncio", "{keyword}": "palavra buscada", "{creative}": "número do anúncio", __CAMPAIGN_NAME__: "nome da campanha", __AID_NAME__: "nome do grupo", __CID_NAME__: "nome do anúncio" };

export function CrmLinks() {
  const { data } = useCrm();
  const [id, setId] = useState("instagram");
  const [page, setPage] = useState(PAGES[0].id);
  const [campaign, setCampaign] = useState("institucional");
  const [content, setContent] = useState("");
  const preset = LINKS.find((item) => item.id === id)!;
  const channel = LINK_CHANNEL[id];
  const ad = Boolean(preset.auto);
  const link = buildLink(id, page, { campaign, content });
  const parts = link.params.split("&").map((part) => part.split(/=(.*)/));
  const used = new Map<string, number>();
  for (const deal of data.deals) if (deal.channel === channel && deal.origin.utm_campaign) used.set(deal.origin.utm_campaign, (used.get(deal.origin.utm_campaign) ?? 0) + 1);
  const ideas = [...new Set([...used.keys(), "institucional"])].slice(0, 5);
  const brought = data.deals.filter((deal) => deal.channel === channel).length;
  let step = 0;
  const number = () => <b aria-hidden="true">{++step}</b>;
  return (
    <div className="crm-links">
      <div className="pl-surface crm-build">
        <section>
          <h2>{number()}Onde você vai colocar?</h2>
          {[true, false].map((paid) => <div key={String(paid)}><h3>{paid ? "Anúncio" : "Sem anúncio"}</h3><div className="crm-where" role="group" aria-label={paid ? "Anúncio" : "Sem anúncio"}>{LINKS.filter((item) => Boolean(item.auto) === paid).map((item) => <button type="button" key={item.id} aria-pressed={id === item.id} onClick={() => { setId(item.id); setContent(""); }}><ChannelMark id={LINK_CHANNEL[item.id]} size={32} /><span>{item.label.replace("Anúncio no ", "")}</span></button>)}</div></div>)}
        </section>
        <section>
          <h2>{number()}Para qual página?</h2>
          <div className="crm-where" data-wide role="group" aria-label="Página">{PAGES.map((item) => <button type="button" key={item.id} aria-pressed={page === item.id} onClick={() => setPage(item.id)}><Globe size={18} /><span>{item.label}<small>{item.hint}</small></span></button>)}</div>
        </section>
        {preset.auto?.campaign ? null : (
          <section>
            <h2>{number()}Qual é a campanha?</h2>
            <Picks label="Campanhas" value={ideas.includes(campaign) ? campaign : null} choose={setCampaign} options={ideas.map((name) => ({ id: name, label: name }))} />
            <label className="crm-withicon"><Megaphone size={16} /><input className="vz-input" aria-label="Nome da campanha" maxLength={80} placeholder={ad ? "O mesmo nome da campanha no Google" : "Ou escreva: dia das mães, semana da vacina…"} value={campaign} onChange={(event) => setCampaign(event.target.value)} /></label>
            {campaign && slug(campaign) !== campaign ? <small className="vz-hint">Vai no link como {slug(campaign) || "vazio"}</small> : null}
          </section>
        )}
        {preset.auto?.content ? null : (
          <section>
            <h2>{number()}{id === "indicacao" ? "Quem indica?" : "Em que lugar?"}</h2>
            {preset.places ? <Picks label="Lugar" value={preset.places.includes(content) ? content : null} choose={(next) => setContent(next === content ? "" : next)} options={preset.places.map((name) => ({ id: name, label: name }))} /> : null}
            <label className="crm-withicon">{id === "indicacao" ? <PencilLine size={16} /> : <MapPin size={16} />}<input className="vz-input" aria-label={id === "indicacao" ? "Nome do parceiro" : "Lugar do link"} maxLength={80} placeholder={id === "indicacao" ? "Nome do parceiro" : "Ou escreva outro"} value={content} onChange={(event) => setContent(event.target.value)} /></label>
          </section>
        )}
      </div>
      <aside className="pl-surface crm-link">
        <header><ChannelMark id={channel} size={38} /><div><h2>{ad ? "Cole no anúncio" : "Seu link"}</h2><p>{channelInfo(channel).label}</p></div></header>
        {link.missing ? <p className="crm-waiting"><MousePointerClick size={18} /> Escolha a campanha e o link aparece aqui.</p> : (
          <>
            <code>{ad ? null : <span>{page}?</span>}{parts.map(([key, value], index) => <span key={key}>{index ? "&" : ""}{key}=<mark>{value}</mark></span>)}</code>
            <div className="pl-actions"><CopyButton key={link.url} text={() => (ad ? link.params : link.url)} label={ad ? "Copiar" : "Copiar link"} />{ad ? <CopyButton key={page} text={() => page} label="Copiar página" /> : <a className="pc-manage" href={page} target="_blank" rel="noopener noreferrer">Ver página <ArrowUpRight size={14} /></a>}</div>
            <p>{preset.where}</p>
            <div className="crm-arrives">
              <h3>Como o lead vai chegar</h3>
              <ChannelTag id={channel} />
              <dl>{parts.filter(([key]) => key !== "utm_medium").map(([key, value]) => <div key={key}><dt>{NAMES[key]}</dt><dd data-auto={Boolean(AUTO[value])}>{AUTO[value] ?? value}</dd></div>)}</dl>
            </div>
          </>
        )}
        <p className="crm-brought">{brought ? <><b>{plural(brought, "lead", "leads")}</b> já {brought === 1 ? "veio" : "vieram"} por aqui</> : "Ninguém veio por aqui ainda"}</p>
        <details><summary><BookOpen size={15} /> O padrão dos nomes <ChevronRight size={15} /></summary>
          <dl className="ct-facts">
            <div><dt>utm_source</dt><dd>Onde a pessoa estava<small>instagram, google, tiktok, whatsapp, email</small></dd></div>
            <div><dt>utm_medium</dt><dd>Como ela chegou<small>paid_social e cpc são anúncio. social, mensagem, email e impresso não são.</small></dd></div>
            <div><dt>utm_campaign</dt><dd>A campanha</dd></div><div><dt>utm_term</dt><dd>O conjunto ou a palavra buscada</dd></div><div><dt>utm_content</dt><dd>O anúncio ou o lugar do link</dd></div>
          </dl>
          <p>Não renomeie campanha nem anúncio depois de publicar: o Instagram continua mandando o nome antigo.</p>
        </details>
      </aside>
    </div>
  );
}
