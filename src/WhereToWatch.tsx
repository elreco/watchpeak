import { useState } from 'react'
import { ArrowUpRight, ChevronRight, MonitorPlay, RefreshCw } from 'lucide-react'
import { type Title } from '../shared/model.ts'
import { offerTypes, watchId, type WatchOffer, type WatchOptions } from '../shared/watch.ts'
import { useLocale } from './Locale.tsx'
import { useResource } from './useResource.ts'
import { Button, Loader, Modal } from './ui/components.tsx'
import './watch.css'

function ProviderMark({ offer }: { offer: WatchOffer }) {
  const [failed, hide] = useState(false)
  return offer.icon && !failed ? (
    <img
      src={offer.icon}
      referrerPolicy="no-referrer"
      alt=""
      width="34"
      height="34"
      onError={() => hide(true)}
    />
  ) : (
    <i aria-hidden>{offer.provider.slice(0, 1)}</i>
  )
}

export function WhereToWatch({ title }: { title: Title }) {
  const id = watchId(title)
  const { tr, tag } = useLocale()
  const [open, show] = useState(false)
  const { data, loading, error, retry } = useResource<WatchOptions>(id ? '/ui/watch/' + id : '')
  if (!id) return null
  const label = tr('Où regarder')
  const country = new Intl.DisplayNames(tag, { type: 'region' }).of('FR')
  const prices = new Intl.NumberFormat(tag, { style: 'currency', currency: 'EUR' })
  const groups = Object.entries(offerTypes)
    .map(([type, name]) => ({ name, offers: (data?.offers ?? []).filter((o) => o.type === type) }))
    .filter((g) => g.offers.length)
  const brands = Array.from(
    new Map(groups.flatMap((g) => g.offers).map((o) => [o.icon ?? o.provider, o])).values(),
  )
  const credit = (
    <a
      className="watchPartner"
      href={data?.link ?? 'https://www.justwatch.com/fr/recherche?q=' + encodeURIComponent(title.name)}
      target="_blank"
      rel="noopener noreferrer"
    >
      <img
        alt="JustWatch"
        referrerPolicy="no-referrer"
        src="https://widget.justwatch.com/assets/JW_logo_color_10px.svg"
        width="82"
        height="13"
      />
    </a>
  )
  return (
    <section className="watchStrip" aria-label={label} id="watch">
      <button
        type="button"
        className="watchTrigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => show(true)}
      >
        <MonitorPlay aria-hidden size={21} />
        <span className="watchLabel">
          {label}
          <small>
            <img width={15} height={11} src="/flags/fr.svg" alt="" />
            {country}
          </small>
        </span>
        <span className="watchStack" aria-hidden>
          {brands.slice(0, 4).map((o) => (
            <ProviderMark key={o.provider} offer={o} />
          ))}
          {brands.length > 4 && <span>+{brands.length - 4}</span>}
        </span>
        <span className="watchMore">
          {loading ? (
            <Loader compact label={tr('Chargement…')} />
          ) : (
            <>
              <span>
                {tr(
                  error
                    ? 'Vérifier la disponibilité'
                    : brands.length
                      ? 'Voir les offres'
                      : 'Disponibilité',
                )}
              </span>
              <ChevronRight size={17} />
            </>
          )}
        </span>
      </button>
      {credit}
      {open && (
        <Modal close={() => show(false)} label={label}>
          <div className="watchSheet">
            <small>
              {label} · {country}
            </small>
            <h2>{title.name}</h2>
            {title.kind === 'anime' && (
              <p>{tr('Les offres concernent la série entière. Vérifie la saison sur la plateforme.')}</p>
            )}
            {loading ? (
              <Loader label={tr('Chargement…')} />
            ) : error ? (
              <div className="watchEmpty" role="status">
                <p>{tr('Les offres sont momentanément indisponibles.')}</p>
                <Button size="sm" onClick={retry}>
                  <RefreshCw />
                  {tr('Réessayer')}
                </Button>
              </div>
            ) : !groups.length ? (
              <p>{tr('Aucune offre répertoriée en France pour ce titre.')}</p>
            ) : (
              groups.map((group) => (
                <section key={group.name}>
                  <h3>{tr(group.name)}</h3>
                  {group.offers.map((o) => (
                    <a href={o.href} key={o.href} target="_blank" rel="sponsored noopener noreferrer">
                      <ProviderMark offer={o} />
                      <b>{o.provider}</b>
                      {o.price !== undefined && <span>{prices.format(o.price)}</span>}
                      <ArrowUpRight aria-hidden size={17} />
                    </a>
                  ))}
                </section>
              ))
            )}
            <div className="watchCredit">
              {credit}
              {!!groups.length && (
                <small>{tr('Watch Peak peut toucher une commission via ces liens.')}</small>
              )}
            </div>
          </div>
        </Modal>
      )}
    </section>
  )
}
